// Windows Shell 不能读取 asar 虚拟路径，任务栏重启图标必须使用真实磁盘文件。
const path = require('node:path');
const APP_ID = 'IKUN.Translator';
const DEV_APP_ID = 'IKUN.Translator.Development';
const TOAST_CLSID = '{548D8A59-B8DC-4D0F-B3B3-FB82F091647A}';
function windowsBranding({ packaged, resourcesPath, appPath, execPath }) {
 const iconPath = packaged
  ? path.join(resourcesPath, 'icons', 'app.ico')
  : path.join(appPath, 'build', 'icon.ico');
 const relaunchCommand = packaged ? `"${execPath}"` : `"${execPath}" "${appPath}"`;
 return { appId: packaged ? APP_ID : DEV_APP_ID, appIconPath: iconPath, appIconIndex: 0, relaunchCommand, relaunchDisplayName: 'IKUN Translator' };
}
module.exports = { APP_ID, DEV_APP_ID, TOAST_CLSID, windowsBranding };
