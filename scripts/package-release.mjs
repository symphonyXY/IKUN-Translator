// 发布命令只编排各阶段；--stage-only 验证发布副本，不覆盖已有成品。
import fs from 'node:fs/promises';
import path from 'node:path';
import { root, removeOwned, run } from './release-utils.mjs';
import { stageApp } from './release/stage-app.mjs';
import { stageResources } from './release/stage-resources.mjs';
import { createSourcePackage } from './release/source-package.mjs';
import { buildArtifacts } from './release/artifacts.mjs';
process.env.ELECTRON_BUILDER_COMPRESSION_LEVEL ??= '1';
const pkg = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8'));
const parent = path.join(root, '.backend-build');
await fs.mkdir(parent, { recursive: true });
const temp = await fs.mkdtemp(path.join(parent, 'release-stage-'));
try {
  const app = await stageApp(temp, pkg);
  const prepared = await stageResources(temp);
  const sourceZip = await createSourcePackage(temp, prepared.runtime);
  if (process.argv.includes('--stage-only')) {
    await run(path.join(root, 'resources/python-runtime/python.exe'), [
      '-I',
      '-B',
      '-c',
      'import zipfile,sys; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; required=["AGENTS.md","docs/architecture.md","docs/contributing.md","docs/changelog.md","docs/third-party-notices.md","assets/brand/source-original.png","scripts/release/stage-app.mjs","src/app/app.tsx"]; assert all(name in z.namelist() for name in required), required',
      sourceZip,
    ]);
    const report = {
      passed: true,
      version: pkg.version,
      runtimeFiles: prepared.runtimeFiles,
      excludedEntries: prepared.excludedFiles,
      sourceZipBytes: (await fs.stat(sourceZip)).size,
      checks: [
        '生产副本去除开发入口',
        '运行库筛选及清单生成',
        '对应源码 ZIP CRC 和新模块路径',
        'agent 导航及集中后的说明文档完整',
        '既有 EXE/ZIP 不作修改',
      ],
    };
    const out = path.join(root, 'artifacts', pkg.version, 'staging');
    await fs.mkdir(out, { recursive: true });
    await fs.writeFile(
      path.join(out, 'package-stage-check.json'),
      JSON.stringify(report, null, 2) + '\n',
    );
    console.log(JSON.stringify(report, null, 2));
  } else {
    await fs.mkdir(path.join(root, 'release'), { recursive: true });
    await buildArtifacts(pkg, app, prepared, sourceZip);
  }
} finally {
  await removeOwned(temp, parent, 'release-stage-');
}
