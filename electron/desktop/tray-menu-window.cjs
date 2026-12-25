// 托盘浮层只开放菜单白名单动作；主窗口隐藏时也可以独立使用。
const path = require('node:path');

function createTrayMenuWindow({ BrowserWindow, ipcMain, screen, load, settings, system, getMenu }) {
  let window;
  let ready = false;
  let requested = false;
  const width = 256,
    height = 312,
    margin = 8;
  const snapshot = () => ({
    settings: settings.snapshot(),
    system: system(),
    items: (getMenu()?.items || []).map(({ id, label, type, enabled, checked }) => ({
      id,
      label,
      type,
      enabled,
      checked,
    })),
  });
  const owns = (event) => window && !window.isDestroyed() && event.sender === window.webContents;
  const hide = () => {
    requested = false;
    if (window && !window.isDestroyed()) window.hide();
  };
  const update = () => {
    if (ready && window && !window.isDestroyed())
      window.webContents.send('tray-menu:changed', snapshot());
  };
  function show() {
    if (!requested || !ready || !window || window.isDestroyed()) return;
    update();
    window.show();
    window.focus();
  }
  function open() {
    const point = screen.getCursorScreenPoint();
    const area = screen.getDisplayNearestPoint(point).workArea;
    const bounds = {
      x: Math.round(
        Math.min(
          Math.max(point.x - width / 2, area.x + margin),
          area.x + area.width - width - margin,
        ),
      ),
      y: Math.round(
        Math.min(
          Math.max(point.y - height, area.y + margin),
          area.y + area.height - height - margin,
        ),
      ),
      width,
      height,
    };
    requested = true;
    if (!window || window.isDestroyed()) {
      ready = false;
      window = new BrowserWindow({
        ...bounds,
        show: false,
        frame: false,
        transparent: true,
        backgroundColor: '#00000000',
        skipTaskbar: true,
        alwaysOnTop: true,
        resizable: false,
        movable: false,
        minimizable: false,
        maximizable: false,
        fullscreenable: false,
        hasShadow: false,
        webPreferences: {
          preload: path.join(__dirname, '../tray-menu-preload.cjs'),
          contextIsolation: true,
          sandbox: true,
          nodeIntegration: false,
        },
      });
      window.on('blur', hide);
      window.on('closed', () => {
        window = null;
        ready = false;
        requested = false;
      });
      window.webContents.once('did-finish-load', () => {
        ready = true;
        show();
      });
      load(window, 'tray');
    } else {
      window.setBounds(bounds);
      show();
    }
  }
  ipcMain.handle('tray-menu:get', (event) => (owns(event) ? snapshot() : null));
  ipcMain.handle('tray-menu:close', (event) => {
    if (owns(event)) hide();
  });
  ipcMain.handle('tray-menu:action', (event, id) => {
    if (!owns(event) || !window.isVisible()) return;
    const item = getMenu()?.items.find((entry) => entry.id === id && entry.type !== 'separator');
    if (!item?.enabled || typeof item.click !== 'function') return;
    hide();
    if (item.type === 'checkbox') item.checked = !item.checked;
    item.click(item);
  });
  return {
    open,
    hide,
    update,
    destroy() {
      requested = false;
      window?.destroy();
    },
    get window() {
      return window;
    },
  };
}
module.exports = { createTrayMenuWindow };
