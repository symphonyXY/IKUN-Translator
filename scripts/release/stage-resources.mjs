// 只筛选发布副本（简中+英文核心离线字体 + 混合 Python 运行库统一归档），绝不改动开发目录。
import fs from 'node:fs/promises';
import path from 'node:path';
import { root, hash, walk, run } from '../release-utils.mjs';
import { includeRuntimePath } from '../runtime-filter.mjs';
import { resourceNames } from './manifest.mjs';

// 简体中文 + 英文核心离线字体（与 resources/backend/offline_assets.py 严格同步）
export const CORE_OFFLINE_FONTS = new Set([
  'LXGWWenKaiGB-Regular.1.520.ttf',
  'SourceHanSerifCN-Bold.ttf',
  'SourceHanSerifCN-Regular.ttf',
  'SourceHanSansCN-Bold.ttf',
  'SourceHanSansCN-Regular.ttf',
  'GoNotoKurrent-Regular.ttf',
  'GoNotoKurrent-Bold.ttf',
  'NotoSans-Regular.ttf',
  'NotoSans-Bold.ttf',
  'NotoSans-Italic.ttf',
  'NotoSans-BoldItalic.ttf',
  'NotoSerif-Regular.ttf',
  'NotoSerif-Bold.ttf',
  'NotoSerif-Italic.ttf',
  'NotoSerif-BoldItalic.ttf',
]);

export async function stageResources(temp) {
  const resources = path.join(temp, 'resources');
  await fs.mkdir(resources);
  let excludedFiles = 0;
  const runtimeRoot = path.join(root, 'resources/python-runtime');
  const offlineFontsRoot = path.join(
    root,
    'resources',
    'offline-assets',
    'home',
    '.cache',
    'babeldoc',
    'fonts',
  );

  for (const name of resourceNames) {
    await fs.cp(path.join(root, 'resources', name), path.join(resources, name), {
      recursive: true,
      filter(source) {
        if (name === 'offline-assets') {
          const relToFonts = path.relative(offlineFontsRoot, source);
          if (relToFonts && !relToFonts.startsWith('..') && !path.isAbsolute(relToFonts)) {
            const keepFont = CORE_OFFLINE_FONTS.has(path.basename(source));
            if (!keepFont) excludedFiles++;
            return keepFont;
          }
          return true;
        }
        if (name !== 'python-runtime') {
          const base = path.basename(source);
          return base !== '__pycache__' && base !== '.git' && !base.endsWith('.pyc');
        }
        const relative = path.relative(runtimeRoot, source);
        const keep = includeRuntimePath(relative);
        if (!keep) excludedFiles++;
        return keep;
      },
    });
  }

  // 为发布副本的精简核心离线资源重算 manifest.json，确保环境自检 100% 匹配。
  const stagedOfflineDir = path.join(resources, 'offline-assets');
  const stagedOfflineHome = path.join(stagedOfflineDir, 'home');
  const sourceOfflineManifest = JSON.parse(
    await fs.readFile(path.join(root, 'resources/offline-assets/manifest.json'), 'utf8'),
  );
  const stagedAssetFiles = [];
  for (const file of await walk(stagedOfflineHome)) {
    stagedAssetFiles.push({
      path: path.relative(stagedOfflineHome, file).replaceAll('\\', '/'),
      size: (await fs.stat(file)).size,
      sha256: await hash(file),
    });
  }
  stagedAssetFiles.sort((a, b) => a.path.localeCompare(b.path));
  await fs.writeFile(
    path.join(stagedOfflineDir, 'manifest.json'),
    JSON.stringify(
      {
        babeldoc: sourceOfflineManifest.babeldoc,
        offlineProfile: 'zh-CN+en-core',
        offlineWarmupVerified: true,
        files: stagedAssetFiles,
      },
      null,
      2,
    ) + '\n',
  );

  const runtime = path.join(resources, 'python-runtime');
  // 将发布副本中的标准库、纯 Python 包与混合包脚本统一预编译为 ZIP_STORED .pyc 归档。
  await run(path.join(root, 'resources/python-runtime/python.exe'), [
    '-I',
    '-B',
    path.join(root, 'scripts/release/optimize-runtime.py'),
    runtime,
  ]);
  const files = [];
  for (const file of await walk(runtime)) {
    files.push({
      path: path.relative(runtime, file).replaceAll('\\', '/'),
      size: (await fs.stat(file)).size,
      sha256: await hash(file),
    });
  }
  files.sort((a, b) => a.path.localeCompare(b.path));
  await fs.writeFile(
    path.join(resources, 'runtime-integrity.json'),
    JSON.stringify({ python: '3.12', files }, null, 2) + '\n',
  );
  return {
    resources,
    runtime,
    runtimeFiles: files.length,
    offlineAssetFiles: stagedAssetFiles.length,
    excludedFiles,
  };
}
