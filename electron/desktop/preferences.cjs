// 偏好修改排队与 Windows 自启确认；失败时只读回状态，不重复写注册表。
const { validate: validateSettings } = require('../settings.cjs');
const STARTUP_NAME = 'IKUN Translator';
function createPreferencesController({
  app,
  settings,
  log,
  validate = validateSettings,
  runtime = process,
  delay = setTimeout,
}) {
  const loginArgs = () => (app.isPackaged ? ['--silent'] : [app.getAppPath(), '--silent']);
  const loginOptions = () => ({ path: runtime.execPath, args: loginArgs(), name: STARTUP_NAME });
  // openAtLogin queries the AUMID value, not our custom startup entry name.
  const getLoginState = () =>
    app
      .getLoginItemSettings({ path: runtime.execPath })
      .launchItems.some(
        (item) => item.name === STARTUP_NAME && item.scope === 'user' && item.enabled,
      );
  async function updateLogin(enabled) {
    if (!app.isPackaged) throw Error('请使用打包后的 IKUN Translator.exe 开启开机自启');
    if (runtime.platform !== 'win32') throw Error('开机自启仅支持 Windows');
    if (getLoginState() === enabled) return;
    app.setLoginItemSettings({ ...loginOptions(), openAtLogin: enabled, enabled });
    let stable = 0;
    for (let i = 0; i < 20; i++) {
      await new Promise((r) => delay(r, 100));
      stable = getLoginState() === enabled ? stable + 1 : 0;
      if (stable >= 3) return;
    }
    throw Error('Windows 未保存自启设置，请检查系统启动项或安全软件拦截提示');
  }
  let preferencesQueue = Promise.resolve();
  function updateSettings(patch) {
    validate(patch);
    if ('port' in patch || 'pillPosition' in patch) throw Error('请使用对应的端口或窗口操作');
    const result = preferencesQueue.then(async () => {
      const loginChanged = Object.hasOwn(patch, 'loginAtStartup');
      if (loginChanged) {
        try {
          await updateLogin(patch.loginAtStartup);
        } catch (error) {
          // Read back only: a second registry write can trigger another security prompt.
          // Publish even if disk persistence fails so the switch reflects the OS state.
          const actual = getLoginState();
          try {
            settings.update({ loginAtStartup: actual });
          } catch (saveError) {
            settings.value.loginAtStartup = actual;
            settings.emit('changed', settings.snapshot());
            log.write(String(saveError) + '\n');
          }
          throw Error(
            !app.isPackaged
              ? '请使用打包后的 IKUN Translator.exe 开启开机自启'
              : '未能保存开机自启设置，已同步系统实际状态。你可以稍后检查系统提示再手动重试。',
          );
        }
      }
      return settings.update(patch);
    });
    preferencesQueue = result.catch(() => {});
    return result;
  }

  return { getLoginState, updateSettings, settled: () => preferencesQueue };
}
module.exports = { createPreferencesController };
