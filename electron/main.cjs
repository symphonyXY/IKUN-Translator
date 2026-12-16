// 主进程负责窗口、托盘与受信任 IPC 编排；环境检测及安装逻辑独立在 environment/。
const {
  app,
  BrowserWindow,
  ipcMain,
  nativeTheme,
  shell,
  powerMonitor,
  Tray,
  Menu,
  Notification,
  dialog,
  clipboard,
  screen,
} = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { Sidecar } = require('./sidecar.cjs');
const { Settings } = require('./settings.cjs');
const { TaskHub } = require('./task-hub.cjs');
const { Pill } = require('./pill.cjs');
const { clearScratch } = require('./cache.cjs');
const { createPreferencesController } = require('./desktop/preferences.cjs');
const { createNotifications } = require('./desktop/notifications.cjs');
const { registerDesktopIpc } = require('./desktop/ipc.cjs');
const { createTrayController } = require('./desktop/tray.cjs');
const { createTrayMenuWindow } = require('./desktop/tray-menu-window.cjs');
const { createWindowAppearance, createMainWindow } = require('./desktop/window.cjs');
const { repairLegacyTaskbarShortcut } = require('./desktop/shortcuts.cjs');
const { APP_ID, DEV_APP_ID, TOAST_CLSID, windowsBranding } = require('./windows-branding.cjs');
app.setName('IKUN Translator');
if (process.platform === 'win32') app.setAppUserModelId(app.isPackaged ? APP_ID : DEV_APP_ID);
const qa = ['--desktop-test', '--companion-test', '--environment-test', '--appearance-test'].some(
  (flag) => process.argv.includes(flag),
);
const { dataDir, preferencesDir, portable } = require('./data-paths.cjs').dataPaths(
  app,
  process.env,
  process.execPath,
  qa,
);
// userData defines the lock namespace, including compatibility with stage 2.
fs.mkdirSync(dataDir, { recursive: true });
app.setPath('userData', dataDir);
app.setPath('sessionData', path.join(dataDir, 'electron-session'));
// Lock before constructing a sidecar or touching preferences.
if (!app.requestSingleInstanceLock()) app.exit(0);
else boot();
function boot() {
  const resources = app.isPackaged ? process.resourcesPath : path.join(__dirname, '../resources');
  const branding = windowsBranding({
    packaged: app.isPackaged,
    resourcesPath: resources,
    appPath: app.getAppPath(),
    execPath: process.execPath,
  });
  const settings = new Settings(preferencesDir);
  // 单一事实来源：兼容迁移旧版 desktop.json 端口，不再双写。
  settings.migrateLegacyPort(path.join(dataDir, 'desktop.json'));
  const sidecar = new Sidecar({ resources, dataDir, port: settings.snapshot().port });
  if (!settings.existedOnLoad && !settings.loadError) {
    try {
      settings.update({ port: sidecar.state.port });
    } catch {}
  }
  const hub = new TaskHub(sidecar);
  let win,
    pill,
    tray,
    trayController,
    trayPopup,
    quitting = false,
    quitComplete = false,
    ready = false;
  const silent = process.argv.includes('--silent');
  let pendingTask = null,
    revealRequested = !silent;
  const appDirectory = path.join(__dirname, '..');
  const { nativeMaterial, system, load, appearance } = createWindowAppearance({
    app,
    nativeTheme,
    settings,
    getMain: () => win,
    getPill: () => pill,
    appDirectory,
  });
  const send = (channel, value) => {
    if (win && !win.isDestroyed()) win.webContents.send(channel, value);
  };
  const errorNotice = (error) => {
    sidecar.log.write(String(error) + '\n');
    send('desktop:error', String(error));
  };
  function showMain(taskId) {
    if (quitting) return;
    revealRequested = true;
    if (taskId) pendingTask = taskId;
    if (!win || win.isDestroyed()) return;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
    if (taskId) {
      pendingTask = taskId;
      if (ready) send('record:focus', taskId);
    }
  }
  app.on('second-instance', () => showMain());
  app.on('activate', () => showMain());
  const preferences = createPreferencesController({ app, settings, log: sidecar.log });
  const { getLoginState, updateSettings } = preferences;
  async function openOutput(taskId) {
    if (taskId !== undefined && !hub.state.tasks.some((t) => t.taskId === taskId && t.hasOutput))
      throw Error('该记录没有可用译文');
    const directory = path.join(dataDir, 'translated');
    fs.mkdirSync(directory, { recursive: true });
    const error = await shell.openPath(directory);
    if (error) throw Error(error);
  }
  const { notify, closeNotifications } = createNotifications({
    app,
    shell,
    Notification,
    settings,
    branding,
    qa,
    portable,
    showMain,
    errorNotice,
    isQuitting: () => quitting,
  });
  const rebuildTray = () => trayController?.rebuildTray();
  async function clearCache() {
    return sidecar.action(async () => {
      const snapshot = await hub.refresh();
      if (sidecar.child && snapshot.unavailable)
        throw Error('无法确认任务状态，请等待连接恢复后再清理');
      if (hub.state.tasks.some((t) => !t.finished))
        throw Error('有活跃翻译任务，结束后再清理临时缓存');
      const running = !!sidecar.child;
      await sidecar._stop();
      try {
        return await clearScratch(dataDir);
      } finally {
        if (running) await sidecar._start();
      }
    });
  }
  app
    .whenReady()
    .then(() => {
      if (process.platform === 'win32') {
        repairLegacyTaskbarShortcut({
          app,
          shell,
          qa,
          iconPath: app.isPackaged ? null : branding.appIconPath,
          errorNotice,
        });
        app.setAppUserModelId(branding.appId);
        app.setToastActivatorCLSID?.(TOAST_CLSID);
        // Respect external changes in Startup Apps; never re-enable at launch.
        const actual = getLoginState();
        if (actual !== settings.snapshot().loginAtStartup)
          try {
            settings.update({ loginAtStartup: actual });
          } catch (error) {
            errorNotice(error);
          }
      }
      const primaryId = screen.getPrimaryDisplay().id;
      const displays = screen.getAllDisplays().map((d) => ({
        workArea: d.workArea,
        isPrimary: d.id === primaryId,
      }));
      const savedBounds = settings.snapshot().windowBounds;
      win = createMainWindow({
        BrowserWindow,
        nativeMaterial,
        branding,
        appDirectory,
        savedBounds,
        displays,
      });
      if (savedBounds?.maximized) win.maximize();
      let boundsTimer = null;
      const persistWindowBounds = () => {
        clearTimeout(boundsTimer);
        boundsTimer = setTimeout(() => {
          if (!win || win.isDestroyed() || quitting) return;
          const maximized = win.isMaximized();
          const rect = maximized ? win.getNormalBounds() : win.getBounds();
          try {
            settings.update({
              windowBounds: {
                x: Math.round(rect.x),
                y: Math.round(rect.y),
                width: Math.round(rect.width),
                height: Math.round(rect.height),
                maximized,
              },
            });
          } catch {}
        }, 350);
      };
      for (const evt of ['move', 'resize', 'maximize', 'unmaximize']) {
        win.on(evt, persistWindowBounds);
      }
      win.on('closed', () => clearTimeout(boundsTimer));
      pill = new Pill({ settings, system, load, showMain, onError: errorNotice });
      appearance();
      tray = new Tray(path.join(__dirname, '../assets/icons/tray.ico'));
      trayController = createTrayController({
        tray,
        Menu,
        app,
        sidecar,
        settings,
        showMain,
        openOutput,
        updateSettings,
        errorNotice,
        useNativeMenu: process.platform !== 'win32',
        onRebuild: () => trayPopup?.update(),
      });
      if (process.platform === 'win32') {
        trayPopup = createTrayMenuWindow({
          BrowserWindow,
          ipcMain,
          screen,
          load,
          settings,
          system,
          getMenu: () => trayController.getMenu(),
        });
        tray.on('right-click', () => trayPopup.open());
      }
      tray.on('double-click', () => showMain());
      tray.on('click', () => showMain());
      rebuildTray();
      win.webContents.on('console-message', (event) => {
        if (event.level === 'error') sidecar.log.write('[renderer] ' + event.message + '\n');
      });
      win.webContents.on('did-fail-load', (_event, code, description) =>
        errorNotice(`UI load failed: ${code} ${description}`),
      );
      win.webContents.once('did-finish-load', () => {
        ready = true;
        if (revealRequested) showMain();
        if (process.argv.includes('--appearance-test'))
          require('../scripts/appearance-smoke.cjs')({
            app,
            win,
            tray,
            trayPopup,
            settings,
            updateSettings,
            sidecar,
            dataDir,
          });
        if (process.argv.includes('--desktop-test'))
          require('../scripts/desktop-smoke.cjs')({ app, win, sidecar, dataDir });
        if (process.argv.includes('--environment-test'))
          require('../scripts/environment-smoke.cjs')({
            app,
            win,
            sidecar,
            hub,
            settings,
            environment,
            updateSettings,
            dataDir,
            dialog,
            clipboard,
            shell,
          });
        if (process.argv.includes('--companion-test'))
          require('../scripts/companion-smoke.cjs')({
            app,
            win,
            sidecar,
            hub,
            settings,
            pill,
            tray,
            notify,
            updateSettings,
            showMain,
            dataDir,
            getLoginState,
            clearCache,
            openOutput,
            getTrayMenu: () => trayController.getMenu(),
          });
      });
      win.on('close', (event) => {
        if (!quitting) {
          event.preventDefault();
          if (settings.snapshot().closeBehavior === 'tray') win.hide();
          else app.quit();
        }
      });
      win.on('query-session-end', () => {
        void sidecar.stop();
      });
      win.on('session-end', () => {
        void sidecar.stop();
      });
      win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      win.webContents.on('will-navigate', (event, url) => {
        if (url !== win.webContents.getURL()) event.preventDefault();
      });
      const environment = registerDesktopIpc({
        ipcMain,
        app,
        win,
        pill,
        showMain,
        send,
        system,
        settings,
        updateSettings,
        hub,
        sidecar,
        openOutput,
        clearCache,
        notify,
        dialog,
        clipboard,
        shell,
        resources,
        dataDir,
        portable,
        takePendingRecord: () => {
          const result = pendingTask;
          pendingTask = null;
          return result;
        },
      });
      sidecar.on('status', (state) => {
        send('engine:changed', state);
        rebuildTray();
      });
      hub.on('changed', (state) => {
        send('backend:changed', state);
        if (!quitting) pill.update(state.tasks);
      });
      hub.on('terminal', (task) => notify(task));
      settings.on('changed', (value) => {
        appearance();
        send('settings:changed', value);
        rebuildTray();
        if (quitting || !value.miniPill) pill.disposeWindow();
        else if (hub.state.tasks.some((t) => !t.finished)) pill.update(hub.state.tasks);
      });
      powerMonitor.on('shutdown', () => {
        void sidecar.stop();
      });
      powerMonitor.on('resume', () => {
        pill.clamp();
        void hub.refresh();
      });
      nativeTheme.on('updated', () => {
        appearance();
        trayPopup?.update();
        send('system:changed', system());
      });
      load(win);
      void sidecar.start();
      if (settings.loadError) errorNotice(settings.loadError);
    })
    .catch((error) => {
      sidecar.log.write(String(error));
      app.quit();
    });
  app.on('before-quit', (event) => {
    if (quitComplete) return;
    event.preventDefault();
    if (quitting) return;
    quitting = true;
    trayPopup?.destroy();
    pill?.disposeWindow();
    closeNotifications();
    Promise.all([sidecar.stop(), preferences.settled()])
      .then(() => {
        hub.close();
        pill?.close();
        tray?.destroy();
        quitComplete = true;
        win?.destroy();
        app.quit();
      })
      .catch((error) => {
        quitting = false;
        errorNotice(error);
        showMain();
      });
  });
  app.on('window-all-closed', () => {
    if (quitting || settings.snapshot().closeBehavior === 'exit') app.quit();
  });
}
