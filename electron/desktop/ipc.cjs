// 桌面 IPC 只接受主窗口或胶囊的可信 frame，并转交业务模块。
const path = require('node:path');
const fs = require('node:fs');
const { registerEnvironment } = require('../environment/ipc.cjs');
function registerDesktopIpc({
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
  takePendingRecord,
  dialog,
  clipboard,
  shell,
  resources,
  dataDir,
  startupMetrics,
}) {
  const resolveDataDir = () => (typeof getDataDir === 'function' ? getDataDir() : dataDir);
  const trusted = (e) =>
    win &&
    !win.isDestroyed() &&
    e.sender === win.webContents &&
    e.senderFrame === win.webContents.mainFrame;
  const pillTrusted = (e) =>
    pill.window &&
    !pill.window.isDestroyed() &&
    e.sender === pill.window.webContents &&
    e.senderFrame === pill.window.webContents.mainFrame;
  const handle = (channel, action, check = trusted) =>
    ipcMain.handle(channel, (event, value) => {
      if (!check(event)) throw Error('Untrusted IPC sender');
      return action(value);
    });
  handle('window:control', (action) => {
    if (action === 'minimize') win.minimize();
    else if (action === 'maximize') {
      if (win.isMaximized()) win.unmaximize();
      else win.maximize();
    } else if (action === 'close') win.close();
  });
  handle('window:maximized', () => !!win.isMaximized());
  handle('clipboard:copy', async (text) => {
    if (typeof text !== 'string' || text.length > 65536) throw Error('复制内容无效');
    await clipboard.writeText(text);
    return true;
  });
  handle('external:open', async (rawUrl) => {
    if (typeof rawUrl !== 'string') throw Error('链接无效');
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' || parsed.hostname !== 'github.com') {
      throw Error('仅允许打开 GitHub 官方链接');
    }
    await shell.openExternal(parsed.toString());
    return true;
  });
  handle('system:get', system);
  handle('settings:get', () => settings.snapshot());
  handle('settings:update', updateSettings);
  handle('backend:activity', () => hub.snapshot());
  handle('backend:cancel', (id) => hub.cancel(id));
  handle('output:open', openOutput);
  handle('cache:clear', clearCache);
  handle('preview:start', () => pill.startPreview((task) => notify(task, true)));
  handle('record:pending', takePendingRecord);
  handle('pill:get', () => pill.payload(), pillTrusted);
  handle('pill:open', () => showMain(pill.current?.taskId), pillTrusted);
  handle('pill:drag', (phase) => pill.drag(phase), pillTrusted);
  const environment = registerEnvironment({
    handle,
    send,
    app,
    win,
    shell,
    dialog,
    clipboard,
    resources,
    dataDir: resolveDataDir(),
    getDataDir: resolveDataDir,
    sidecar,
    settings,
    hub,
    startupMetrics,
  });
  for (const [channel, action] of Object.entries({
    'engine:get': () => sidecar.snapshot(),
    'engine:start': () => sidecar.start(),
    'engine:stop': () => sidecar.stop(),
    'engine:restart': () => sidecar.restart(),
    'engine:port': async (port) => {
      const result = await sidecar.setPort(port);
      settings.update({ port: result.port });
      return result;
    },
    'logs:open': () => {
      const directory = path.join(resolveDataDir(), 'logs');
      fs.mkdirSync(directory, { recursive: true });
      return shell.openPath(directory);
    },
    'storage:get': () => (typeof getStorageInfo === 'function' ? getStorageInfo() : null),
    'storage:choose': async () => {
      if (typeof switchDataDir !== 'function') throw Error('当前环境不支持修改数据目录');
      const result = await dialog.showOpenDialog(win, {
        title: '选择数据与译文保存目录（推荐 D 盘或大容量分区）',
        defaultPath: resolveDataDir(),
        properties: ['openDirectory', 'createDirectory'],
      });
      if (result.canceled || !result.filePaths.length) return { canceled: true };
      const updated = await switchDataDir(result.filePaths[0], { resetToDefault: false });
      return { canceled: false, ...updated };
    },
    'storage:reset': async () => {
      if (typeof switchDataDir !== 'function') throw Error('当前环境不支持重置数据目录');
      return switchDataDir(null, { resetToDefault: true });
    },
    'paper:sync': (options) => paperView?.sync(options) ?? { visible: false },
    'paper:reload': () => paperView?.reload() ?? false,
    'paper:open-browser': () => paperView?.openInBrowser(),
    'paper:open-output': async () => {
      const directory = path.join(resolveDataDir(), 'translated', 'omni-paper');
      fs.mkdirSync(directory, { recursive: true });
      const error = await shell.openPath(directory);
      if (error) throw Error(error);
    },
  }))
    handle(channel, action);

  return environment;
}
module.exports = { registerDesktopIpc };
