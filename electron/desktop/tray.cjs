// 托盘菜单独立维护；引擎、自启和退出仍调用原有业务控制器。
function createTrayController({
  tray,
  Menu,
  app,
  sidecar,
  settings,
  showMain,
  openOutput,
  updateSettings,
  errorNotice,
  useNativeMenu = true,
  onRebuild = () => {},
}) {
  let trayMenu;
  function rebuildTray() {
    if (!tray || tray.isDestroyed()) return;
    const state = sidecar.snapshot(),
      busy = ['starting', 'stopping'].includes(state.status);
    tray.setToolTip('IKUN Translator · ' + state.message);
    trayMenu = Menu.buildFromTemplate([
      { id: 'open', label: '打开主窗口', click: () => showMain() },
      { type: 'separator' },
      {
        id: 'engine',
        label: state.status === 'running' ? '暂停翻译引擎' : '启动翻译引擎',
        enabled: !busy,
        click: () =>
          void (state.status === 'running' ? sidecar.stop() : sidecar.start()).catch(errorNotice),
      },
      {
        id: 'restart',
        label: '重启翻译引擎',
        enabled: !busy,
        click: () => void sidecar.restart().catch(errorNotice),
      },
      { type: 'separator' },
      { id: 'output', label: '打开译文目录', click: () => void openOutput().catch(errorNotice) },
      {
        id: 'startup',
        label: '开机静默自启',
        type: 'checkbox',
        checked: settings.snapshot().loginAtStartup,
        click: (item) => {
          void updateSettings({ loginAtStartup: item.checked }).catch((error) => {
            errorNotice(error);
            rebuildTray();
          });
        },
      },
      { type: 'separator' },
      { id: 'quit', label: '彻底退出', click: () => app.quit() },
    ]);
    if (useNativeMenu) tray.setContextMenu(trayMenu);
    onRebuild();
  }

  return { rebuildTray, getMenu: () => trayMenu };
}
module.exports = { createTrayController };
