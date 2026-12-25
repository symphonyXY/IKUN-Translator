const { test } = require('node:test');
const assert = require('node:assert/strict');
const { repairLegacyTaskbarShortcut } = require('../electron/desktop/shortcuts.cjs');
const { APP_ID, DEV_APP_ID } = require('../electron/windows-branding.cjs');

function context(details, overrides = {}) {
  const writes = [],
    errors = [];
  return {
    writes,
    errors,
    app: { getPath: () => 'C:/用户/AppData/Roaming' },
    runtime: { platform: 'win32' },
    qa: false,
    errorNotice: (message) => errors.push(message),
    shell: {
      readShortcutLink() {
        if (!details) throw Error('not found');
        return details;
      },
      writeShortcutLink(...args) {
        writes.push(args);
        return true;
      },
    },
    ...overrides,
  };
}
const legacy = {
  target: 'C:\\源码 目录\\IKUN Translator\\node_modules\\electron\\dist\\electron.exe',
  appUserModelId: APP_ID,
  args: '',
  icon: '',
};

test('legacy Electron shortcut stops competing with the installed app for its taskbar identity', () => {
  const ctx = context(legacy);
  assert.equal(repairLegacyTaskbarShortcut(ctx), true);
  assert.equal(ctx.writes.length, 1);
  const [shortcut, operation, changes] = ctx.writes[0];
  assert.ok(shortcut.endsWith('Electron.lnk'));
  assert.equal(operation, 'update');
  assert.deepEqual(changes, { appUserModelId: DEV_APP_ID });
  assert.deepEqual(ctx.errors, []);
  // A second launch after the repair leaves the shortcut alone.
  ctx.shell.readShortcutLink = () => ({ ...legacy, ...changes });
  assert.equal(repairLegacyTaskbarShortcut(ctx), false);
  assert.equal(ctx.writes.length, 1);
});

test('missing and unrelated shortcuts, QA and other platforms are untouched', () => {
  for (const ctx of [
    context(null),
    context({ ...legacy, appUserModelId: 'Other.Application' }),
    context({ ...legacy, target: 'C:\\Other\\electron.exe' }),
    context({ ...legacy, target: 'D:\\IKUN Translator\\IKUN Translator.exe' }),
    context(legacy, { qa: true }),
    context(legacy, { runtime: { platform: 'linux' } }),
  ]) {
    assert.equal(repairLegacyTaskbarShortcut(ctx), false);
    assert.deepEqual(ctx.writes, []);
    assert.deepEqual(ctx.errors, []);
  }
});

test('dev shortcut icon is updated when iconPath is supplied under DEV_APP_ID', () => {
  const ctx = context({ ...legacy, appUserModelId: DEV_APP_ID, icon: '' }, { iconPath: 'C:\\源码 目录\\build\\icon.ico' });
  assert.equal(repairLegacyTaskbarShortcut(ctx), true);
  assert.equal(ctx.writes.length, 1);
  assert.deepEqual(ctx.writes[0][2], {
    appUserModelId: DEV_APP_ID,
    icon: 'C:\\源码 目录\\build\\icon.ico',
    iconIndex: 0,
  });
  ctx.shell.readShortcutLink = () => ({ ...legacy, appUserModelId: DEV_APP_ID, icon: 'C:\\源码 目录\\build\\icon.ico' });
  assert.equal(repairLegacyTaskbarShortcut(ctx), false);
});

test('shortcut write failure is reported without preventing application startup', () => {
  const ctx = context(legacy);
  ctx.shell.writeShortcutLink = () => false;
  assert.equal(repairLegacyTaskbarShortcut(ctx), false);
  assert.match(ctx.errors[0], /修复旧开发版任务栏标识失败/);
});
