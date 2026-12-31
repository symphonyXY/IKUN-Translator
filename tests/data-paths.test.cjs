const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  dataPaths,
  normalizeCustomDataDir,
  validateDataDirPath,
} = require('../electron/data-paths.cjs');
const { Settings } = require('../electron/settings.cjs');

test('installed mode prefers writable D drive by default, falls back to LocalAppData when D is unavailable, and QA mode stays isolated', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ikun-paths-'));
  const exe = path.join(dir, 'IKUN Translator.exe');
  const app = { isPackaged: true, getPath: () => path.join(dir, 'Roaming') };
  const env = {
    APPDATA: path.join(dir, 'Roaming'),
    LOCALAPPDATA: path.join(dir, 'Local'),
    IKUN_QA_DATA_DIR: path.join(dir, 'QA'),
  };
  try {
    const withD = dataPaths(app, env, exe, false, {
      platform: 'win32',
      probeDrive: () => true,
      customDataDir: null,
    });
    assert.equal(withD.dataDir, path.join('D:\\', 'IKUN Translator Data'));
    assert.equal(withD.defaultDataDir, path.join('D:\\', 'IKUN Translator Data'));
    assert.equal(withD.preferencesDir, path.join(dir, 'Roaming', 'IKUN Translator'));
    assert.equal(withD.isCustomDataDir, false);

    const noD = dataPaths(app, env, exe, false, {
      platform: 'win32',
      probeDrive: () => false,
      customDataDir: null,
    });
    assert.equal(noD.dataDir, path.join(dir, 'Local', 'IKUN Translator'));
    assert.equal(noD.defaultDataDir, path.join(dir, 'Local', 'IKUN Translator'));
    assert.equal(noD.isCustomDataDir, false);

    const isolated = dataPaths(app, env, exe, true);
    assert.equal(isolated.dataDir, path.join(dir, 'QA', 'IKUN Translator'));
    assert.equal(isolated.preferencesDir, path.join(dir, 'QA', 'IKUN Translator', 'preferences'));
    assert.equal(isolated.shellDataDir, isolated.dataDir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('custom dataDir from settings.json is honored, drive roots append app folder, and invalid paths are rejected', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ikun-custom-path-'));
  const app = { isPackaged: true, getPath: () => path.join(dir, 'Roaming') };
  const env = {
    APPDATA: path.join(dir, 'Roaming'),
    LOCALAPPDATA: path.join(dir, 'Local'),
  };
  try {
    const prefsDir = path.join(dir, 'Roaming', 'IKUN Translator');
    const customTarget = path.join(dir, 'MyPapers');
    const settings = new Settings(prefsDir);
    settings.update({ dataDir: customTarget });
    assert.equal(new Settings(prefsDir).snapshot().dataDir, customTarget);

    const resolved = dataPaths(app, env, path.join(dir, 'app.exe'), false, {
      platform: 'win32',
      probeDrive: () => false,
      ensureWritable: true,
    });
    assert.equal(resolved.dataDir, customTarget);
    assert.equal(resolved.isCustomDataDir, true);
    assert.equal(resolved.fallbackNotice, '');

    assert.equal(normalizeCustomDataDir('D:\\'), path.join('D:\\', 'IKUN Translator Data'));
    assert.throws(
      () => validateDataDirPath('C:\\Windows\\System32'),
      /Windows 系统目录/,
    );
    assert.throws(
      () =>
        validateDataDirPath(path.join(dir, 'install', 'resources', 'sub'), {
          resources: path.join(dir, 'install', 'resources'),
        }),
      /安装目录/,
    );
    assert.throws(() => settings.update({ dataDir: 'relative/path' }), /设置值无效/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
