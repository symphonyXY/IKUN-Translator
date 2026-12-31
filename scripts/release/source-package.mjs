// 汇总可重建的纯净源码与 AGPL 上游对应源码；剔除误入的编译二进制、演示动图与重复大文件。
import fs from 'node:fs/promises';
import path from 'node:path';
import { root, run } from '../release-utils.mjs';
import { sourcePaths, reusableScripts } from './manifest.mjs';

const exclusions = new Set(['__pycache__', 'pip-cache', '.git']);
const binaryExtensions = /\.(?:pyc|pyo|pyd|dll|so|dylib|exe|lib|a|pdb)$/i;
const sourceFilter = (source) => {
  const base = path.basename(source);
  if (exclusions.has(base)) return false;
  if (binaryExtensions.test(base)) return false;
  const normalized = source.replaceAll('\\', '/');
  // 剔除大体积演示动图、已随运行资源分发的压缩字体与上游说明配图，保留全部源码、字体许可与文本文档。
  if (normalized.endsWith('.gif')) return false;
  if (normalized.endsWith('.ttf.xz')) return false;
  if (normalized.includes('/babeldoc-source/docs/images/')) return false;
  if (normalized.includes('/public/assets/fonts/')) return false;
  return true;
};

export async function createSourcePackage(temp, runtime) {
  const source = path.join(temp, 'source');
  await fs.mkdir(source);
  for (const name of sourcePaths) {
    const srcPath = path.join(root, name);
    try {
      await fs.access(srcPath);
    } catch {
      continue;
    }
    await fs.cp(srcPath, path.join(source, name), {
      recursive: true,
      filter: sourceFilter,
    });
  }
  for (const name of reusableScripts) {
    const destination = path.join(source, 'scripts', name);
    await fs.mkdir(path.dirname(destination), { recursive: true });
    await fs.copyFile(path.join(root, 'scripts', name), destination);
  }
  const build = path.join(root, '.backend-build');
  for (const name of ['plugin', 'tools', 'LICENSE']) {
    await fs.cp(path.join(build, 'upstream', name), path.join(source, 'upstream', name), {
      recursive: true,
      filter: sourceFilter,
    });
  }
  await fs.cp(path.join(build, 'babeldoc-source'), path.join(source, 'upstream/BabelDOC'), {
    recursive: true,
    filter: sourceFilter,
  });
  const sitePackages = path.join(runtime, 'Lib/site-packages');
  const entries = await fs.readdir(sitePackages);
  const pdf2zhDist = entries.find((entry) => /^pdf2zh_next-.*\.dist-info$/i.test(entry));
  const babeldocDist = entries.find((entry) => /^babeldoc-.*\.dist-info$/i.test(entry));
  if (!pdf2zhDist || !babeldocDist) {
    throw new Error('Missing pdf2zh_next or babeldoc .dist-info metadata in python-runtime');
  }
  const installedBabelVersion = babeldocDist.replace(/^babeldoc-|\.dist-info$/gi, '');
  try {
    const pyproject = await fs.readFile(
      path.join(build, 'babeldoc-source', 'pyproject.toml'),
      'utf8',
    );
    const matched = pyproject.match(/^\s*version\s*=\s*"([^"]+)"/m);
    if (matched && matched[1] !== installedBabelVersion) {
      throw new Error(
        `AGPL 对应源码版本不一致：babeldoc-source 为 ${matched[1]}，运行库安装为 ${installedBabelVersion}`,
      );
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  for (const name of ['pdf2zh_next', pdf2zhDist, 'babeldoc', babeldocDist]) {
    await fs.cp(path.join(sitePackages, name), path.join(source, 'engines', name), {
      recursive: true,
      filter: sourceFilter,
    });
  }
  const archive = path.join(temp, 'CORRESPONDING-SOURCE.zip');
  await run(path.join(root, 'resources/python-runtime/python.exe'), [
    '-I',
    '-B',
    '-c',
    'import pathlib,zipfile,sys; r=pathlib.Path(sys.argv[1]); z=zipfile.ZipFile(sys.argv[2],"w",zipfile.ZIP_DEFLATED,compresslevel=6); [z.write(p,p.relative_to(r)) for p in sorted(r.rglob("*")) if p.is_file()]; z.close()',
    source,
    archive,
  ]);
  return archive;
}
