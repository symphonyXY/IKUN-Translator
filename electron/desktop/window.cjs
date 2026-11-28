// 窗口外观、生产/开发页面地址与安全窗口选项集中维护。
const path = require('node:path');
const os = require('node:os');
function createWindowAppearance({
  app,
  nativeTheme,
  settings,
  getMain,
  getPill,
  appDirectory,
  runtime = process,
}) {
  const nativeMaterial =
    runtime.platform === 'win32' && Number(os.release().split('.')[2] || 0) >= 22621;
  const system = () => ({
    nativeMaterial,
    dark: nativeTheme.shouldUseDarkColors,
    highContrast: nativeTheme.inForcedColorsMode,
    reducedTransparency: !!nativeTheme.prefersReducedTransparency,
  });

  function load(window, kind = 'main') {
    const query = kind === 'main' ? {} : { window: kind };
    if (!app.isPackaged && (runtime.env.VITE_DEV_SERVER_URL || runtime.argv.includes('--dev'))) {
      const url = new URL(runtime.env.VITE_DEV_SERVER_URL || 'http://127.0.0.1:5173');
      if (kind !== 'main') url.searchParams.set('window', kind);
      void window.loadURL(url.toString());
    } else void window.loadFile(path.join(appDirectory, 'dist/index.html'), { query });
  }
  function appearance() {
    const win = getMain(),
      pill = getPill();
    const value = settings.snapshot();
    nativeTheme.themeSource = value.theme;
    if (win && !win.isDestroyed()) {
      if (nativeMaterial)
        try {
          win.setBackgroundMaterial(
            system().highContrast || system().reducedTransparency || value.material === 'solid'
              ? 'none'
              : value.material === 'clear'
                ? 'acrylic'
                : 'mica',
          );
        } catch {}
    }
    pill?.material();
  }

  return { nativeMaterial, system, load, appearance };
}
function createMainWindow({
  BrowserWindow,
  nativeMaterial,
  branding,
  appDirectory,
  runtime = process,
}) {
  let win;
  win = new BrowserWindow({
    width: 1240,
    height: 820,
    minWidth: 860,
    minHeight: 620,
    show: false,
    backgroundColor: nativeMaterial ? '#00000000' : '#eeeeef',
    // ICO 内含 16–256px 图层，任务栏与 Alt+Tab 可各自选取正确尺寸。
    icon: branding.appIconPath,
    frame: false,
    webPreferences: {
      preload: path.join(appDirectory, 'electron/preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  if (runtime.platform === 'win32') win.setAppDetails(branding);

  return win;
}
module.exports = { createWindowAppearance, createMainWindow };
