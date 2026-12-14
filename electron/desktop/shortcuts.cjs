const path = require('node:path');
const { APP_ID, DEV_APP_ID } = require('../windows-branding.cjs');

// Older development builds registered Electron.lnk under the release app ID,
// or kept Electron's default atom icon under DEV_APP_ID.
// Explorer can select that shortcut even when the HWND has the correct icon.
function repairLegacyTaskbarShortcut({ app, shell, qa, iconPath, errorNotice, runtime = process }) {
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
  if (!/[\\/]node_modules[\\/]electron[\\/]dist[\\/]electron\.exe$/i.test(details.target))
    return false;
  const isLegacyId = details.appUserModelId === APP_ID;
  const isDevId = details.appUserModelId === DEV_APP_ID;
  if (!isLegacyId && !isDevId) return false;
  const needsIcon =
    Boolean(iconPath) &&
    String(details.icon || '').toLowerCase() !== String(iconPath).toLowerCase();
  if (!isLegacyId && !needsIcon) return false;
  const updates = { appUserModelId: DEV_APP_ID };
  if (needsIcon) {
    updates.icon = iconPath;
    updates.iconIndex = 0;
  }
  try {
    if (!shell.writeShortcutLink(shortcut, 'update', updates))
      throw Error('Windows 未能更新旧开发版快捷方式');
    return true;
  } catch (error) {
    errorNotice('修复旧开发版任务栏标识失败：' + String(error));
    return false;
  }
}

module.exports = { repairLegacyTaskbarShortcut };
