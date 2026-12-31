// 主进程负责窗口、托盘与受信任 IPC 编排；按需加载非首屏模块以最大化冷启动速度。
const { performance } = require('node:perf_hooks');
const PROCESS_START = performance.now();
const {
  app,
  BrowserWindow,
  WebContentsView,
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
  protocol,
  net,
} = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const { APP_ID, DEV_APP_ID, TOAST_CLSID, windowsBranding } = require('./windows-branding.cjs');

app.setName('IKUN Translator');
if (process.platform === 'win32') app.setAppUserModelId(app.isPackaged ? APP_ID : DEV_APP_ID);

// 注册只读离线字体协议，复用 offline-assets 中已校验的字体文件，免去 app.asar 冗余副本。
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'ikun-asset',
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true },
  },
]);

const {
  dataPaths,
  validateDataDirPath,
} = require('./data-paths.cjs');
const qa = ['--desktop-test', '--companion-test', '--environment-test', '--appearance-test'].some(
  (flag) => process.argv.includes(flag),
);
const initialResources = app.isPackaged ? process.resourcesPath : path.join(__dirname, '../resources');
const {
  dataDir: initialDataDir,
  defaultDataDir,
  shellDataDir,
  preferencesDir,
  fallbackNotice,
} = dataPaths(app, process.env, process.execPath, qa, {
  ensureWritable: true,
  resources: initialResources,
  appPath: app.getAppPath(),
});
fs.mkdirSync(shellDataDir, { recursive: true });
fs.mkdirSync(initialDataDir, { recursive: true });
app.setPath('userData', shellDataDir);
app.setPath('sessionData', path.join(shellDataDir, 'electron-session'));

// 单实例锁前置，重复启动时毫秒级退出且不加载业务模块。
if (!app.requestSingleInstanceLock()) {
  app.exit(0);
} else {
  boot();
}

function boot() {
  const { StartupMetrics } = require('./desktop/startup-metrics.cjs');
  const startupMetrics = new StartupMetrics(PROCESS_START);
  startupMetrics.mark('lockMs');

  const { Sidecar } = require('./sidecar.cjs');
  const { Settings } = require('./settings.cjs');
  const { TaskHub } = require('./task-hub.cjs');
  const { Pill } = require('./pill.cjs');
  const { createPreferencesController } = require('./desktop/preferences.cjs');
  const { createNotifications } = require('./desktop/notifications.cjs');
  const { registerDesktopIpc } = require('./desktop/ipc.cjs');
  const { createPaperView } = require('./desktop/paper-view.cjs');
  const { createWindowAppearance, createMainWindow } = require('./desktop/window.cjs');

  const resources = initialResources;
  let currentDataDir = initialDataDir;
  const getDataDir = () => currentDataDir;
  const branding = windowsBranding({
    packaged: app.isPackaged,
    resourcesPath: resources,
    appPath: app.getAppPath(),
    execPath: process.execPath,
  });
  const settings = new Settings(preferencesDir);
  const sidecar = new Sidecar({
    resources,
    dataDir: currentDataDir,
    port: settings.snapshot().port,
    isolated: qa,
  });
  if (!settings.existedOnLoad && !settings.loadError) {
    try {
      settings.update({ port: sidecar.state.port });
    } catch {}
  }
  const hub = new TaskHub(sidecar);
  // 与 Chromium 初始化并行拉起内置引擎，缩短冷启动等待。
  void sidecar.start();

  let win,
    pill,
    paperView,
    tray,
    trayController,
    trayPopup,
    desktopChromeReady = false,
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
    const directory = path.join(currentDataDir, 'translated');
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
    showMain,
    errorNotice,
    isQuitting: () => quitting,
  });
  const rebuildTray = () => trayController?.rebuildTray();
  async function clearCache() {
    const { clearScratch } = require('./cache.cjs');
    return sidecar.action(async () => {
      const snapshot = await hub.refresh();
      if (sidecar.child && snapshot.unavailable)
        throw Error('无法确认任务状态，请等待连接恢复后再清理');
      if (hub.state.tasks.some((t) => !t.finished))
        throw Error('有活跃翻译任务，结束后再清理临时缓存');
      const running = !!sidecar.child;
      await sidecar._stop();
      try {
        return await clearScratch(currentDataDir);
      } finally {
        if (running) await sidecar._start();
      }
    });
  }
  const getStorageInfo = () => ({
    dataDir: currentDataDir,
    defaultDataDir,
    isCustom: currentDataDir.toLowerCase() !== defaultDataDir.toLowerCase(),
    isPreferredDrive: currentDataDir.toLowerCase().startsWith('d:\\'),
    outputDir: path.join(currentDataDir, 'translated'),
    omniOutputDir: path.join(currentDataDir, 'translated', 'omni-paper'),
  });

  function registerOfflineFontProtocol() {
    const fallbackFont = path.join(
      resources,
      'offline-assets',
      'home',
      '.cache',
      'babeldoc',
      'fonts',
      'SourceHanSansCN-Regular.ttf',
    );
    protocol.handle('ikun-asset', (request) => {
      try {
        const parsed = new URL(request.url);
        if (
          parsed.hostname === 'fonts' &&
          parsed.pathname === '/SourceHanSansCN-Regular.ttf' &&
          fs.existsSync(fallbackFont)
        ) {
          return net.fetch(pathToFileURL(fallbackFont).toString());
        }
      } catch {}
      return new Response('Not Found', { status: 404 });
    });
  }

  // 非首屏桌面外设延后至窗口首帧后初始化，避免阻塞冷启动亮窗。
  function ensureDesktopChrome() {
    if (desktopChromeReady || quitting) return;
    desktopChromeReady = true;
    const { createTrayController } = require('./desktop/tray.cjs');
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
      const { createTrayMenuWindow } = require('./desktop/tray-menu-window.cjs');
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

    if (process.platform === 'win32') {
      const { repairLegacyTaskbarShortcut } = require('./desktop/shortcuts.cjs');
      repairLegacyTaskbarShortcut({
        app,
        shell,
        qa,
        iconPath: app.isPackaged ? null : branding.appIconPath,
        errorNotice,
      });
      // 仅读回系统真实自启状态，绝不在启动时自动写入注册表。
      const actual = getLoginState();
      if (actual !== settings.snapshot().loginAtStartup) {
        try {
          settings.update({ loginAtStartup: actual });
        } catch (error) {
          errorNotice(error);
        }
      }
    }
  }

  app
    .whenReady()
    .then(() => {
      startupMetrics.mark('appReadyMs');
      registerOfflineFontProtocol();
      if (process.platform === 'win32') {
        app.setAppUserModelId(branding.appId);
        app.setToastActivatorCLSID?.(TOAST_CLSID);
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
      startupMetrics.mark('windowCreatedMs');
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
      win.on('maximize', () => send('window:maximized', true));
      win.on('unmaximize', () => send('window:maximized', false));
      win.on('closed', () => clearTimeout(boundsTimer));

      pill = new Pill({ settings, system, load, showMain, onError: errorNotice });
      paperView = createPaperView({
        WebContentsView,
        win,
        app,
        shell,
        sidecar,
        settings,
        system,
        dataDir: currentDataDir,
        send,
        errorNotice,
      });
      appearance();

      let environment;
      async function switchDataDir(rawTarget, { resetToDefault = false } = {}) {
        const snapshot = await hub.refresh();
        if (sidecar.child && snapshot.unavailable) {
          throw Error('无法确认任务状态，请等待引擎恢复后再更改目录');
        }
        if (hub.state.tasks.some((t) => !t.finished)) {
          throw Error('当前有正在进行的翻译任务，请等待完成或取消后再更改目录');
        }
        const nextDir = resetToDefault
          ? defaultDataDir
          : validateDataDirPath(rawTarget, { resources, appPath: app.getAppPath() });
        if (nextDir.toLowerCase() === currentDataDir.toLowerCase()) {
          return { changed: false, ...getStorageInfo() };
        }
        const { dataIntegrity } = require('./environment/diagnostics.cjs');
        fs.mkdirSync(nextDir, { recursive: true });
        const probe = await dataIntegrity(nextDir);
        if (!probe.writable) throw Error('所选目录无法写入，请检查文件夹权限');

        const isDefault = nextDir.toLowerCase() === defaultDataDir.toLowerCase();
        settings.update({ dataDir: isDefault ? null : nextDir });
        await sidecar.setDataDir(nextDir);
        currentDataDir = nextDir;
        environment?.setDataDir?.(nextDir);
        paperView?.setDataDir?.(nextDir);
        const info = getStorageInfo();
        send('storage:changed', info);
        return { changed: true, ...info };
      }

      environment = registerDesktopIpc({
        ipcMain,
        app,
        win,
        pill,
        paperView,
        showMain,
        send,
        system,
        settings,
        updateSettings,
        hub,
        sidecar,
        openOutput,
        clearCache,
        getStorageInfo,
        switchDataDir,
        getDataDir,
        notify,
        dialog,
        clipboard,
        shell,
        resources,
        dataDir: currentDataDir,
        startupMetrics,
        takePendingRecord: () => {
          const result = pendingTask;
          pendingTask = null;
          return result;
        },
      });

      win.webContents.on('console-message', (event) => {
        if (event.level === 'error') sidecar.log.write('[renderer] ' + event.message + '\n');
      });
      win.webContents.on('did-fail-load', (_event, code, description) =>
        errorNotice(`UI load failed: ${code} ${description}`),
      );
      win.once('ready-to-show', () => {
        if (revealRequested) showMain();
        startupMetrics.mark('windowShownMs');
        startupMetrics.maybeFlush(sidecar.log, { silent });
        setImmediate(ensureDesktopChrome);
      });
      win.webContents.once('did-finish-load', () => {
        ready = true;
        startupMetrics.mark('domReadyMs');
        if (revealRequested && !win.isVisible()) {
          showMain();
          startupMetrics.mark('windowShownMs');
        }
        startupMetrics.maybeFlush(sidecar.log, { silent });
        if (pendingTask && win.isVisible()) send('record:focus', pendingTask);
        if (qa) ensureDesktopChrome();
        if (process.argv.includes('--appearance-test'))
          require('../scripts/appearance-smoke.cjs')({
            app,
            win,
            tray,
            trayPopup,
            settings,
            updateSettings,
            sidecar,
            dataDir: currentDataDir,
          });
        if (process.argv.includes('--desktop-test'))
          require('../scripts/desktop-smoke.cjs')({ app, win, sidecar, dataDir: currentDataDir });
        if (process.argv.includes('--environment-test'))
          require('../scripts/environment-smoke.cjs')({
            app,
            win,
            sidecar,
            hub,
            settings,
            environment,
            updateSettings,
            dataDir: currentDataDir,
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
            dataDir: currentDataDir,
            getLoginState,
            clearCache,
            openOutput,
            getTrayMenu: () => trayController.getMenu(),
          });
      });

      // 先触发页面加载，让 Chromium 尽早首帧渲染。
      load(win);

      // 静默启动或极端情况下兜底保证托盘就绪。
      const chromeFallback = setTimeout(ensureDesktopChrome, silent ? 60 : 400);
      chromeFallback.unref?.();

      win.on('close', (event) => {
        if (!quitting) {
          event.preventDefault();
          if (settings.snapshot().closeBehavior === 'tray') {
            ensureDesktopChrome();
            win.hide();
          } else {
            app.quit();
          }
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

      sidecar.on('status', (state) => {
        if (state.status === 'running') {
          startupMetrics.mark('engineReadyMs');
          startupMetrics.maybeFlush(sidecar.log, { silent });
        }
        paperView?.handleEngineStatus(state);
        send('engine:changed', state);
        rebuildTray();
      });
      if (sidecar.snapshot().status === 'running') {
        startupMetrics.mark('engineReadyMs');
        startupMetrics.maybeFlush(sidecar.log, { silent });
      }
      hub.on('changed', (state) => {
        send('backend:changed', state);
        if (!quitting) pill.update(state.tasks);
      });
      hub.on('terminal', (task) => notify(task));
      settings.on('changed', (value) => {
        appearance();
        void paperView?.applyTheme();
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
        void paperView?.applyTheme();
        trayPopup?.update();
        send('system:changed', system());
      });
      if (settings.loadError) errorNotice(settings.loadError);
      if (fallbackNotice) errorNotice(fallbackNotice);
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
    startupMetrics.flush(sidecar.log);
    paperView?.destroy();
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
