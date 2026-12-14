const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createPreferencesController } = require('../electron/desktop/preferences.cjs');
const { createNotifications } = require('../electron/desktop/notifications.cjs');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../electron/main.cjs'), 'utf8');
// Run the actual main-process handlers with inert OS adapters. Never write startup
// registry entries or Start Menu links during this regression suite.
function handlers({
  packaged = true,
  blocked = false,
  throwWrite = false,
  existing = false,
  common = false,
} = {}) {
  let actual = false,
    writes = 0,
    links = 0;
  const messages = [];
  const settings = {
    value: { loginAtStartup: false },
    snapshot() {
      return { ...this.value };
    },
    update(patch) {
      Object.assign(this.value, patch);
      return this.snapshot();
    },
    emit() {},
  };
  const context = {
    app: {
      isPackaged: packaged,
      getAppPath: () => '/app',
      getPath: () => '/roaming',
      getLoginItemSettings: () => ({
        launchItems: actual ? [{ name: 'IKUN Translator', scope: 'user', enabled: true }] : [],
      }),
      setLoginItemSettings(value) {
        writes++;
        if (throwWrite) throw Error('blocked');
        if (!blocked) actual = value.openAtLogin;
      },
    },
    settings,
    validate: () => {},
    process: {
      platform: 'win32',
      execPath: '/app/IKUN Translator.exe',
      env: { ProgramData: '/common' },
    },
    STARTUP_NAME: 'IKUN Translator',
    APP_ID: 'IKUN.Translator',
    TOAST_CLSID: 'test',
    qa: false,
    portable: false,
    path,
    __dirname: '/app/electron',
    fs: {
      existsSync: (p) => (p.replaceAll('\\', '/').startsWith('/common') ? common : existing),
      mkdirSync() {},
    },
    shell: {
      writeShortcutLink() {
        links++;
        return true;
      },
    },
    errorNotice: (m) => messages.push(m),
    sidecar: { log: { write() {} } },
    setTimeout: (callback) => {
      callback();
      return 0;
    },
  };
  context.branding = { appIconPath: '/app/resources/icons/app.ico' };
  const preferences = createPreferencesController({
    app: context.app,
    settings,
    log: context.sidecar.log,
    validate: context.validate,
    runtime: context.process,
    delay: context.setTimeout,
  });
  context.update = preferences.updateSettings;
  context.ensure = createNotifications({
    ...context,
    runtime: context.process,
    isQuitting: () => false,
    showMain: () => {},
  }).ensureShortcut;

  return {
    context,
    settings,
    writes: () => writes,
    links: () => links,
    setActual: (v) => {
      actual = v;
    },
  };
}
test('blocked native startup write reads real state without a rollback write', async () => {
  for (const throwWrite of [false, true]) {
    const h = handlers({ blocked: true, throwWrite });
    await assert.rejects(h.context.update({ loginAtStartup: true }), /已同步系统实际状态/);
    assert.equal(h.writes(), 1);
    assert.equal(h.settings.snapshot().loginAtStartup, false);
  }
});
test('development switch never registers electron.exe and resynchronizes preferences', async () => {
  const h = handlers({ packaged: false });
  h.settings.value.loginAtStartup = true;
  await assert.rejects(
    h.context.update({ loginAtStartup: true }),
    /请使用打包后的 IKUN Translator.exe 开启开机自启/,
  );
  assert.equal(h.writes(), 0);
  assert.equal(h.settings.snapshot().loginAtStartup, false);
});
test('packaged explicit toggle writes once, matching state and unrelated changes do not write', async () => {
  const h = handlers();
  await h.context.update({ theme: 'dark' });
  assert.equal(h.writes(), 0);
  await h.context.update({ loginAtStartup: true });
  assert.equal(h.writes(), 1);
  await h.context.update({ loginAtStartup: true });
  assert.equal(h.writes(), 1);
});
test('persistence failure after native success never triggers another registry write', async () => {
  const h = handlers();
  h.settings.update = () => {
    throw Error('disk unavailable');
  };
  await assert.rejects(h.context.update({ loginAtStartup: true }), /disk unavailable/);
  assert.equal(h.writes(), 1);
});
test('notification shortcut preserves user/installer links and is never created by development builds', () => {
  for (const options of [{ existing: true }, { common: true }, { packaged: false }]) {
    const h = handlers(options);
    h.context.ensure();
    assert.equal(h.links(), 0);
  }
  const h = handlers();
  h.context.ensure();
  assert.equal(h.links(), 1);
});
test('creating desktop controllers never writes startup or shortcut state', () => {
  const h = handlers();
  assert.equal(h.writes(), 0);
  assert.equal(h.links(), 0);
  assert.ok(!source.includes('setLoginItemSettings('));
  assert.ok(!source.includes('.ensureShortcut('));
});
