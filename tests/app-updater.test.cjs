const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { Readable } = require('node:stream');
const {
  AppUpdater,
  normalizeVersion,
  expectedAssetName,
  buildReleaseUrls,
  parseSha256Sums,
  isAllowedDownloadUrl,
} = require('../electron/environment/app-updater.cjs');
const builderConfig = require('../electron-builder.cjs');

function sha256Buffer(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function makeByteStream(chunks, onChunk) {
  let index = 0;
  return new ReadableStream({
    async pull(controller) {
      if (index >= chunks.length) {
        controller.close();
        return;
      }
      const chunk = chunks[index++];
      if (onChunk) await onChunk(index);
      controller.enqueue(chunk);
    },
  });
}

test('helper functions normalize versions, resolve asset names, parse SHA256SUMS and restrict hosts', () => {
  assert.equal(normalizeVersion('v1.2.3'), '1.2.3');
  assert.equal(normalizeVersion('1.2.3'), '1.2.3');
  assert.equal(expectedAssetName('v1.2.0', false), 'IKUN-Translator-Setup-1.2.0-x64.exe');
  assert.equal(expectedAssetName('1.2.0', true), 'IKUN-Translator-Portable-1.2.0-x64.zip');

  const urls = buildReleaseUrls('v1.2.0', false);
  assert.equal(urls.releaseUrl, 'https://github.com/symphonyXY/IKUN-Translator/releases/tag/v1.2.0');
  assert.equal(
    urls.assetUrl,
    'https://github.com/symphonyXY/IKUN-Translator/releases/download/v1.2.0/IKUN-Translator-Setup-1.2.0-x64.exe',
  );
  assert.equal(
    urls.checksumUrl,
    'https://github.com/symphonyXY/IKUN-Translator/releases/download/v1.2.0/SHA256SUMS.txt',
  );

  const hashA = 'a'.repeat(64);
  const hashB = 'b'.repeat(64);
  const sums = parseSha256Sums(
    `# comment\n${hashA}  IKUN-Translator-Setup-1.2.0-x64.exe\r\n${hashB} *IKUN-Translator-Portable-1.2.0-x64.zip\n`,
  );
  assert.equal(sums.get('IKUN-Translator-Setup-1.2.0-x64.exe'), hashA);
  assert.equal(sums.get('IKUN-Translator-Portable-1.2.0-x64.zip'), hashB);

  assert.equal(isAllowedDownloadUrl('https://github.com/symphonyXY/IKUN-Translator/releases/download/v1.2.0/a.exe'), true);
  assert.equal(isAllowedDownloadUrl('https://objects.githubusercontent.com/some/blob'), true);
  assert.equal(isAllowedDownloadUrl('http://github.com/insecure'), false);
  assert.equal(isAllowedDownloadUrl('https://evil.example.com/setup.exe'), false);
});

test('electron-builder NSIS sets uninstallDisplayName without version suffix', () => {
  assert.equal(builderConfig.nsis.uninstallDisplayName, 'IKUN Translator');
});

test('AppUpdater check detects up-to-date and available versions via 302 redirect', async () => {
  const fetcher = async (url) => {
    assert.ok(url.endsWith('/releases/latest'));
    return {
      status: 302,
      headers: new Map([['location', 'https://github.com/symphonyXY/IKUN-Translator/releases/tag/v1.2.0']]),
    };
  };

  const updater = new AppUpdater({ appVersion: '1.1.0', portable: false, fetcher });
  const state = await updater.check({ force: true });
  assert.equal(state.status, 'available');
  assert.equal(state.available, true);
  assert.equal(state.latestVersion, '1.2.0');
  assert.equal(state.assetName, 'IKUN-Translator-Setup-1.2.0-x64.exe');

  const alreadyLatest = new AppUpdater({ appVersion: '1.2.0', portable: false, fetcher });
  const latestState = await alreadyLatest.check({ force: true });
  assert.equal(latestState.status, 'up-to-date');
  assert.equal(latestState.available, false);
});

test('AppUpdater downloads, verifies SHA-256, stops sidecar and launches installer', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ikun-updater-test-'));
  try {
    const payload = Buffer.from('fake-installer-binary-payload-for-test');
    const digest = sha256Buffer(payload);
    const assetName = 'IKUN-Translator-Setup-1.2.0-x64.exe';
    const progressEvents = [];

    const fetcher = async (url) => {
      if (url.endsWith('/releases/latest')) {
        return {
          status: 302,
          headers: new Map([['location', 'https://github.com/symphonyXY/IKUN-Translator/releases/tag/v1.2.0']]),
        };
      }
      if (url.endsWith('/SHA256SUMS.txt')) {
        return {
          status: 200,
          ok: true,
          headers: new Map(),
          text: async () => `${digest}  ${assetName}\n`,
        };
      }
      if (url.includes('/releases/download/')) {
        return {
          status: 302,
          headers: new Map([['location', 'https://objects.githubusercontent.com/assets/' + assetName]]),
        };
      }
      if (url.startsWith('https://objects.githubusercontent.com/')) {
        return {
          status: 200,
          ok: true,
          headers: new Map([['content-length', String(payload.length)]]),
          body: makeByteStream([payload.subarray(0, 12), payload.subarray(12)]),
        };
      }
      throw Error('Unexpected URL: ' + url);
    };

    let stopped = false;
    let spawned = null;
    let quitCalled = false;
    const updater = new AppUpdater({
      appVersion: '1.1.0',
      portable: false,
      downloadsDir: tmpDir,
      fetcher,
      onProgress: (s) => progressEvents.push(s.status),
      sidecar: { stop: async () => { stopped = true; } },
      hub: { state: { tasks: [] } },
      spawnImpl: (file, args, opts) => {
        spawned = { file, args, opts };
        return { unref() {} };
      },
      quitApp: () => { quitCalled = true; },
    });

    const ready = await updater.download();
    assert.equal(ready.status, 'ready');
    assert.equal(ready.verifiedSha256, digest);
    assert.ok(ready.downloadedPath.endsWith(assetName));
    assert.ok(progressEvents.includes('downloading'));
    assert.ok(progressEvents.includes('verifying'));
    assert.ok(progressEvents.includes('ready'));

    const installResult = await updater.install();
    assert.equal(installResult.launched, true);
    assert.equal(stopped, true);
    assert.equal(spawned.file, ready.downloadedPath);
    assert.equal(spawned.opts.detached, true);

    await new Promise((r) => setTimeout(r, 320));
    assert.equal(quitCalled, true);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('AppUpdater rejects SHA-256 mismatch and deletes partial file', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ikun-updater-bad-'));
  try {
    const payload = Buffer.from('corrupted-bytes');
    const wrongDigest = '0'.repeat(64);
    const assetName = 'IKUN-Translator-Setup-1.2.0-x64.exe';

    const fetcher = async (url) => {
      if (url.endsWith('/releases/latest')) {
        return {
          status: 302,
          headers: new Map([['location', 'https://github.com/symphonyXY/IKUN-Translator/releases/tag/v1.2.0']]),
        };
      }
      if (url.endsWith('/SHA256SUMS.txt')) {
        return { status: 200, ok: true, headers: new Map(), text: async () => `${wrongDigest}  ${assetName}\n` };
      }
      return {
        status: 200,
        ok: true,
        headers: new Map([['content-length', String(payload.length)]]),
        body: makeByteStream([payload]),
      };
    };

    const updater = new AppUpdater({ appVersion: '1.1.0', portable: false, downloadsDir: tmpDir, fetcher });
    await assert.rejects(() => updater.download(), /SHA-256 校验失败/);
    const entries = await fs.readdir(tmpDir);
    assert.deepEqual(entries, []);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('AppUpdater blocks install while a translation task is active and handles portable mode via Explorer', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ikun-updater-portable-'));
  try {
    const payload = Buffer.from('portable-zip-bytes');
    const digest = sha256Buffer(payload);
    const assetName = 'IKUN-Translator-Portable-1.2.0-x64.zip';

    const fetcher = async (url) => {
      if (url.endsWith('/releases/latest')) {
        return {
          status: 302,
          headers: new Map([['location', 'https://github.com/symphonyXY/IKUN-Translator/releases/tag/v1.2.0']]),
        };
      }
      if (url.endsWith('/SHA256SUMS.txt')) {
        return { status: 200, ok: true, headers: new Map(), text: async () => `${digest}  ${assetName}\n` };
      }
      return {
        status: 200,
        ok: true,
        headers: new Map([['content-length', String(payload.length)]]),
        body: makeByteStream([payload]),
      };
    };

    let revealed = null;
    const hub = { state: { tasks: [{ taskId: '1', finished: false }] } };
    const updater = new AppUpdater({
      appVersion: '1.1.0',
      portable: true,
      downloadsDir: tmpDir,
      fetcher,
      hub,
      shell: { showItemInFolder: (p) => { revealed = p; } },
    });

    await updater.download();
    await assert.rejects(() => updater.install(), /正在进行的翻译任务/);

    hub.state.tasks = [{ taskId: '1', finished: true }];
    const result = await updater.install();
    assert.equal(result.launched, false);
    assert.equal(result.portable, true);
    assert.equal(revealed, result.path);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
