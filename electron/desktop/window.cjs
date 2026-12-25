// 窗口外观、多屏安全边界、生产/开发页面地址与安全窗口选项集中维护。
const path = require('node:path');
const os = require('node:os');
const { clampWindowBounds } = require('./window-bounds.cjs');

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
    // 夜间护眼采用暗色底层画布，保持原生标题栏与系统阴影协调。
    nativeTheme.themeSource = value.theme === 'eyecare' ? 'dark' : value.theme;
    if (win && !win.isDestroyed()) {
      if (nativeMaterial) {
        const opacity = typeof value.glassOpacity === 'number' ? value.glassOpacity : 50;
        const material =
          system().highContrast ||
          system().reducedTransparency ||
          value.material === 'solid' ||
          opacity >= 92
            ? 'none'
            : opacity <= 35 || value.material === 'clear'
              ? 'acrylic'
              : 'mica';
        try {
          win.setBackgroundMaterial(material);
        } catch {}
      }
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
  savedBounds = null,
  displays = null,
  runtime = process,
}) {
  const fallback = { width: 1240, height: 820, minWidth: 860, minHeight: 620 };
  const clamped =
    Array.isArray(displays) && displays.length
      ? clampWindowBounds(savedBounds, displays, fallback)
      : null;
  const options = {
    width: clamped ? clamped.width : fallback.width,
    height: clamped ? clamped.height : fallback.height,
    minWidth: fallback.minWidth,
    minHeight: fallback.minHeight,
    show: false,
    backgroundColor: nativeMaterial ? '#00000000' : '#f5f5f7',
    // ICO 内含 16–256px 图层，任务栏与 Alt+Tab 可各自选取正确尺寸。
    icon: branding.appIconPath,
    frame: false,
    webPreferences: {
      preload: path.join(appDirectory, 'electron/preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  };
  if (clamped) {
    options.x = clamped.x;
    options.y = clamped.y;
  }
  const win = new BrowserWindow(options);
  if (runtime.platform === 'win32') {
    win.setAppDetails(branding);
    win.setIcon?.(branding.appIconPath);
  }
  return win;
}

module.exports = { createWindowAppearance, createMainWindow };
