// 成品构建与清单输出；准备阶段不触碰已经交付的 EXE 和 ZIP。
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { root, run, hash } from '../release-utils.mjs';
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
  const portable = path.join(release, `IKUN-Translator-Portable-${pkg.version}-x64.zip`);
  await run(path.join(root, 'resources/python-runtime/python.exe'), [
    '-I',
    '-B',
    '-c',
    'import pathlib,zipfile,sys; r=pathlib.Path(sys.argv[1]); z=zipfile.ZipFile(sys.argv[2],"w",zipfile.ZIP_DEFLATED,compresslevel=6); [z.write(p,p.relative_to(r)) for p in r.rglob("*") if p.is_file()]; z.writestr("portable.flag","IKUN portable mode: user data is stored in adjacent data/ directory.\\n"); z.close()',
    path.join(release, 'win-unpacked'),
    portable,
  ]);
  const artifacts = [];
  for (const file of [
    path.join(release, `IKUN-Translator-Setup-${pkg.version}-x64.exe`),
    portable,
  ]) {
    artifacts.push({
      file: path.basename(file),
      bytes: (await fs.stat(file)).size,
      sha256: await hash(file),
    });
  }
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
