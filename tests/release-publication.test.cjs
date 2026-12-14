const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');

test('publication finds draft releases when the by-tag API returns 404', async () => {
  const { getRelease } = await import('../scripts/release/github.mjs');
  const draft = { id: 123, tag_name: 'v1.0.0', draft: true, assets: [] };
  const unavailable = Object.assign(new Error('Not found'), { stderr: 'gh: Not Found (HTTP 404)' });
  const call = (args) => {
    if (args[1].includes('/tags/')) throw unavailable;
    assert.ok(args.includes('--paginate'));
    assert.ok(args.includes('--slurp'));
    return JSON.stringify([[], [draft]]);
  };
  assert.deepEqual(getRelease('v1.0.0', false, call), draft);
  assert.equal(getRelease('v2.0.0', true, call), null);
  assert.throws(() => getRelease('v2.0.0', false, call), /Not found/);
  assert.throws(
    () =>
      getRelease('v1.0.0', true, () => {
        throw new Error('Authentication failed');
      }),
    /Authentication failed/,
  );
});

test('publication refuses incomplete or corrupted GitHub assets', async () => {
  const { verifyAssets } = await import('../scripts/release/github.mjs');
  const expected = [{ file: 'Setup.exe', bytes: 10, sha256: 'abc' }];
  const release = {
    prerelease: false,
    assets: [{ name: 'Setup.exe', size: 10, digest: 'sha256:abc', state: 'uploaded' }],
  };
  verifyAssets(release, expected);
  assert.throws(() => verifyAssets({ ...release, assets: [] }, expected));
  assert.throws(() =>
    verifyAssets(
      { ...release, assets: [{ ...release.assets[0], digest: 'sha256:wrong' }] },
      expected,
    ),
  );
  assert.throws(() => verifyAssets({ ...release, prerelease: true }, expected));
});

test('cleanup keeps current, newer and unrelated files and requires every old package to be archived', async () => {
  const { pruneArchivedPackages, compareVersions } = await import('../scripts/release/github.mjs');
  assert.equal(compareVersions('1.10.0', '1.9.0'), 1);
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'ikun-release-test-'));
  try {
    const names = [
      'IKUN-Translator-Setup-1.0.0-x64.exe',
      'IKUN-Translator-Portable-1.0.0-x64.zip',
      'IKUN-Translator-Setup-1.1.0-x64.exe',
      'IKUN-Translator-Setup-2.0.0-x64.exe',
      'personal.zip',
    ];
    for (const name of names) await fs.writeFile(path.join(directory, name), name);
    const assets = names.slice(0, 2).map((name) => ({
      name,
      size: Buffer.byteLength(name),
      digest: 'sha256:' + createHash('sha256').update(name).digest('hex'),
      state: 'uploaded',
    }));
    const archived = { draft: false, prerelease: false, assets };
    await assert.rejects(
      pruneArchivedPackages(directory, '1.1.0', async () => ({ ...archived, assets: [assets[0]] })),
    );
    assert.deepEqual((await fs.readdir(directory)).sort(), [...names].sort());
    await assert.rejects(
      pruneArchivedPackages(directory, '1.1.0', async () => ({ ...archived, draft: true })),
    );
    await assert.rejects(
      pruneArchivedPackages(directory, '1.1.0', async () => ({
        ...archived,
        assets: assets.map((a) => ({ ...a, digest: 'sha256:wrong' })),
      })),
    );
    assert.deepEqual((await fs.readdir(directory)).sort(), [...names].sort());
    assert.deepEqual(
      (
        await pruneArchivedPackages(directory, '1.1.0', async (tag) => {
          assert.equal(tag, 'v1.0.0');
          return archived;
        })
      ).sort(),
      names.slice(0, 2).sort(),
    );
    assert.deepEqual((await fs.readdir(directory)).sort(), names.slice(2).sort());
  } finally {
    assert.ok(path.basename(directory).startsWith('ikun-release-test-'));
    assert.equal(path.dirname(directory), os.tmpdir());
    await fs.rm(directory, { recursive: true, force: true });
  }
});
