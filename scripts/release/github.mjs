// GitHub 发布校验与本地归档清理；只删除已在远端核验过的旧分发包。
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { hash, root } from '../release-utils.mjs';

export const repository = 'symphonyXY/IKUN-Translator';
const versionPattern = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

export function compareVersions(left, right) {
  assert.match(left, versionPattern);
  assert.match(right, versionPattern);
  const a = left.split('.').map(BigInt);
  const b = right.split('.').map(BigInt);
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  }
  return 0;
}

export function command(executable, args) {
  return execFileSync(executable, args, {
    cwd: root,
    windowsHide: true,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 8 * 1024 * 1024,
  }).trim();
}

export function gh(args) {
  return command(process.env.IKUN_GH_BIN || 'gh', args);
}

export function getRelease(tag, optional = false, call = gh) {
  try {
    return JSON.parse(call(['api', `repos/${repository}/releases/tags/${tag}`]));
  } catch (error) {
    if (!/HTTP 404/.test(String(error.stderr))) throw error;
    // 按标签接口可能只返回已发布版本；通过列表发现维护者可见的草稿。
    const pages = JSON.parse(
      call(['api', '--paginate', '--slurp', `repos/${repository}/releases?per_page=100`]),
    );
    const release = pages.flat().find((entry) => entry.tag_name === tag);
    if (release) return release;
    if (optional) return null;
    throw error;
  }
}

export function verifyAssets(release, expected) {
  assert.equal(release.prerelease, false, '只接受正式版本');
  assert.equal(release.assets.length, expected.length, 'Release 附件必须与白名单一致');
  for (const file of expected) {
    const asset = release.assets.find((entry) => entry.name === file.file);
    assert.ok(asset, `缺少远端附件：${file.file}`);
    assert.equal(asset.state, 'uploaded', file.file);
    assert.equal(asset.size, file.bytes, `${file.file} 大小不符`);
    assert.equal(asset.digest, `sha256:${file.sha256}`, `${file.file} SHA-256 不符`);
  }
}

export async function readArtifacts(directory, version) {
  compareVersions(version, version);
  const manifest = JSON.parse(
    await fs.readFile(path.join(directory, 'release-manifest.json'), 'utf8'),
  );
  assert.equal(manifest.version, version);
  const names = [
    `IKUN-Translator-Setup-${version}-x64.exe`,
    `IKUN-Translator-Portable-${version}-x64.zip`,
  ];
  assert.deepEqual(
    manifest.artifacts.map((entry) => entry.file),
    names,
  );
  for (const artifact of manifest.artifacts) {
    const file = path.join(directory, artifact.file);
    const stat = await fs.lstat(file);
    assert.ok(stat.isFile() && !stat.isSymbolicLink(), file);
    assert.equal(stat.size, artifact.bytes, file);
    assert.equal(await hash(file), artifact.sha256, `${file} SHA-256 不符`);
  }
  const sums = path.join(directory, 'SHA256SUMS.txt');
  assert.equal(
    await fs.readFile(sums, 'utf8'),
    manifest.artifacts.map((a) => `${a.sha256}  ${a.file}`).join('\n') + '\n',
  );
  return [
    ...manifest.artifacts,
    { file: 'SHA256SUMS.txt', bytes: (await fs.stat(sums)).size, sha256: await hash(sums) },
  ];
}

export async function pruneArchivedPackages(directory, version, lookup = getRelease) {
  compareVersions(version, version);
  const releaseDirectory = path.resolve(directory);
  const versions = new Map();
  const pending = [];
  for (const entry of await fs.readdir(releaseDirectory, { withFileTypes: true })) {
    const match =
      /^IKUN-Translator-(?:Setup-(\d+\.\d+\.\d+)-x64\.exe|Portable-(\d+\.\d+\.\d+)-x64\.zip)$/.exec(
        entry.name,
      );
    if (!match) continue;
    const oldVersion = match[1] || match[2];
    if (compareVersions(oldVersion, version) >= 0) continue;
    assert.ok(entry.isFile() && !entry.isSymbolicLink(), `拒绝清理非普通文件：${entry.name}`);
    const file = path.resolve(releaseDirectory, entry.name);
    assert.equal(path.dirname(file), releaseDirectory, '清理目录越界');
    if (!versions.has(oldVersion)) versions.set(oldVersion, await lookup(`v${oldVersion}`));
    const archived = versions.get(oldVersion);
    assert.ok(
      archived && !archived.draft && !archived.prerelease,
      `${entry.name} 尚未归档为正式 Release`,
    );
    const asset = archived.assets.find((item) => item.name === entry.name);
    const stat = await fs.lstat(file);
    assert.ok(asset && asset.state === 'uploaded', `${entry.name} 缺少远端归档附件`);
    assert.equal(asset.size, stat.size, `${entry.name} 归档大小不符`);
    assert.equal(asset.digest, `sha256:${await hash(file)}`, `${entry.name} 归档 SHA-256 不符`);
    pending.push(file);
  }
  // 全部归档核验通过才开始删除；不递归扫描，也不删除用户数据或远端内容。
  for (const file of pending) await fs.unlink(file);
  return pending.map((file) => path.basename(file));
}
