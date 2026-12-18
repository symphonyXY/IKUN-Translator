// 成品构建与清单输出；仅构建 Windows x64 离线安装版 EXE 与 SHA-256 清单。
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { root, hash } from '../release-utils.mjs';
const require = createRequire(import.meta.url);

export async function buildArtifacts(pkg, app, prepared, sourceZip) {
  const { build, Platform, Arch } = require('electron-builder');
  const config = require('../../electron-builder.cjs');
  config.directories = { ...config.directories, app };
  config.extraResources = config.extraResources.map((entry) =>
    entry.from === 'resources' ? { ...entry, from: prepared.resources } : entry,
  );
  config.extraFiles = [...config.extraFiles, { from: sourceZip, to: 'CORRESPONDING-SOURCE.zip' }];
  await build({ targets: Platform.WINDOWS.createTarget(['nsis'], Arch.x64), config });
  const release = path.join(root, 'release');
  const setup = path.join(release, `IKUN-Translator-Setup-${pkg.version}-x64.exe`);
  const artifacts = [
    {
      file: path.basename(setup),
      bytes: (await fs.stat(setup)).size,
      sha256: await hash(setup),
    },
  ];
  await fs.writeFile(
    path.join(release, 'SHA256SUMS.txt'),
    artifacts.map((a) => `${a.sha256}  ${a.file}`).join('\n') + '\n',
  );
  await fs.writeFile(
    path.join(release, 'release-manifest.json'),
    JSON.stringify(
      {
        version: pkg.version,
        artifacts,
        runtimeFiles: prepared.runtimeFiles,
        excludedCacheEntries: prepared.excludedFiles,
      },
      null,
      2,
    ) + '\n',
  );
  console.log(JSON.stringify(artifacts, null, 2));
}
