const path = require('node:path');
const { APP_ID, DEV_APP_ID } = require('../windows-branding.cjs');

// Older development builds registered Electron.lnk under the release app ID.
// Explorer can select that shortcut even when the HWND has the correct icon.
function repairLegacyTaskbarShortcut({ app, shell, qa, errorNotice, runtime = process }) {
  if (runtime.platform !== 'win32' || qa) return false;
  const shortcut = path.join(
    app.getPath('appData'),
    'Microsoft',
    'Windows',
    'Start Menu',
    'Programs',
    'Electron.lnk',
  );
  let details;
  try {
    details = shell.readShortcutLink(shortcut);
  } catch {
    // The legacy shortcut is normally absent. Never create it.
    return false;
  }
  if (
    details.appUserModelId !== APP_ID ||
    !/[\\/]node_modules[\\/]electron[\\/]dist[\\/]electron\.exe$/i.test(details.target)
  )
    return false;
  try {
    // Update only its identity, preserving the user's target, arguments and icon.
    if (!shell.writeShortcutLink(shortcut, 'update', { appUserModelId: DEV_APP_ID }))
      throw Error('Windows 未能更新旧开发版快捷方式');
    return true;
  } catch (error) {
    errorNotice('修复旧开发版任务栏标识失败：' + String(error));
    return false;
  }
}

module.exports = { repairLegacyTaskbarShortcut };
