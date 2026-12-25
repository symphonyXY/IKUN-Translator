// 成品构建与清单输出；裁剪无用 Chromium 外语包并用 64 位零中转流式载荷封装 EXE。
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { root, hash, removeOwned } from '../release-utils.mjs';
import { withFastNsisPayload } from './nsis-fast.mjs';
const require = createRequire(import.meta.url);

const KEPT_LOCALES = new Set(['zh-CN.pak', 'en-US.pak']);

async function pruneElectronUnpacked(unpackedDir) {
  const localesDir = path.join(unpackedDir, 'locales');
  try {
    const entries = await fs.readdir(localesDir);
    await Promise.all(
      entries
        .filter((name) => !KEPT_LOCALES.has(name))
        .map((name) => fs.rm(path.join(localesDir, name), { force: true })),
    );
  } catch {}
  // 移除 Electron 默认占位包，避免额外占用空间与文件句柄。
  await fs
    .rm(path.join(unpackedDir, 'resources', 'default_app.asar'), { force: true })
    .catch(() => {});
}

async function syncUnpacked(sourceDir, targetDir) {
  try {
    await fs.rm(targetDir, { recursive: true, force: true });
    await fs.cp(sourceDir, targetDir, { recursive: true });
    return;
  } catch (error) {
    if (!['EBUSY', 'EPERM', 'ENOTEMPTY'].includes(error?.code)) throw error;
  }
  await fs.mkdir(targetDir, { recursive: true });
  const targetEntries = await fs.readdir(targetDir, { withFileTypes: true }).catch(() => []);
  for (const entry of targetEntries) {
    const targetPath = path.join(targetDir, entry.name);
    if (entry.name === 'resources') continue;
    await fs.rm(targetPath, { recursive: true, force: true }).catch(() => {});
  }
  const resTarget = path.join(targetDir, 'resources');
  const resEntries = await fs.readdir(resTarget, { withFileTypes: true }).catch(() => []);
  for (const entry of resEntries) {
    if (entry.name === 'default_app.asar') continue;
    await fs.rm(path.join(resTarget, entry.name), { recursive: true, force: true }).catch(() => {});
  }
  await fs.cp(sourceDir, targetDir, { recursive: true, force: true });
}

export async function buildArtifacts(pkg, app, prepared, sourceZip) {
  const { build, Platform, Arch } = require('electron-builder');
  const config = require('../../electron-builder.cjs');
  const buildOut = await fs.mkdtemp(path.join(os.tmpdir(), 'ikun-release-out-'));
  const unpackedDir = path.join(buildOut, 'win-unpacked');
  const setupName = `IKUN-Translator-Setup-${pkg.version}-x64.exe`;
  const buildSetupPath = path.join(buildOut, setupName);

  config.directories = { ...config.directories, app, output: buildOut };
  config.extraResources = config.extraResources.map((entry) =>
    entry.from === 'resources' ? { ...entry, from: prepared.resources } : entry,
  );
  config.extraFiles = [...config.extraFiles, { from: sourceZip, to: 'CORRESPONDING-SOURCE.zip' }];
  config.afterPack = async (context) => {
    await pruneElectronUnpacked(context.appOutDir);
  };

  try {
    await withFastNsisPayload(unpackedDir, buildSetupPath, (effectiveOptionComputed) =>
      build({
        targets: Platform.WINDOWS.createTarget(['nsis'], Arch.x64),
        config,
        effectiveOptionComputed,
      }),
    );
    const release = path.join(root, 'release');
    await fs.mkdir(release, { recursive: true });
    const setup = path.join(release, setupName);
    await fs.copyFile(buildSetupPath, setup);
    await syncUnpacked(unpackedDir, path.join(release, 'win-unpacked'));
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
          offlineAssetFiles: prepared.offlineAssetFiles,
          excludedCacheEntries: prepared.excludedFiles,
        },
        null,
        2,
      ) + '\n',
    );
    console.log(JSON.stringify(artifacts, null, 2));
  } finally {
    await removeOwned(buildOut, os.tmpdir(), 'ikun-release-out-');
  }
}
