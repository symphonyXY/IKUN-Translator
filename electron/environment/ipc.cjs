// 为受信任主窗口注册有限的自检、实时进度、取消、修复及上游检测操作；渲染层不能任意读写路径。
const path = require('node:path');
const fs = require('node:fs/promises');
const { ZoteroManager } = require('./zotero.cjs');
const { Diagnostics } = require('./diagnostics.cjs');
const { repairResources } = require('./repair.cjs');
const { UpstreamChecker } = require('./upstream.cjs');
const { AppUpdater } = require('./app-updater.cjs');

function registerEnvironment({
  handle,
  send,
  app,
  win,
  shell,
  dialog,
  clipboard,
  resources,
  dataDir,
  getDataDir,
  sidecar,
  settings,
  hub,
  startupMetrics,
}) {
  const resolveDataDir = () => (typeof getDataDir === 'function' ? getDataDir() : dataDir);
  const zotero = new ZoteroManager({ resources, dataDir: resolveDataDir() });
  const upstream = new UpstreamChecker({ resources, appVersion: app.getVersion() });
  const updater = new AppUpdater({
    appVersion: app.getVersion(),
    downloadsDir: path.join(app.getPath('downloads'), 'IKUN Translator Updates'),
    sidecar,
    hub,
    shell,
    quitApp: () => app.quit(),
    onProgress: (payload) => {
      if (typeof send === 'function') send('app:update-progress', payload);
    },
  });
  const diagnostics = new Diagnostics({
    resources,
    dataDir,
    sidecar,
    zotero,
    settings,
    hub,
    startupMetrics,
    onProgress: (payload) => {
      if (typeof send === 'function') send('environment:check-progress', payload);
    },
  });

  handle('environment:get', () => diagnostics.summary());
  handle('environment:check', () => diagnostics.run());
  handle('environment:check-cancel', () => ({ cancelled: diagnostics.cancel() }));
  handle('environment:check-upstream', (options) =>
    upstream.check({ force: Boolean(options?.force) }),
  );
  handle('app:update-state', () => updater.getState());
  handle('app:check-update', (options) => updater.check({ force: Boolean(options?.force) }));
  handle('app:download-update', () => updater.download());
  handle('app:cancel-update', () => updater.cancelDownload());
  handle('app:install-update', () => updater.install());
  handle('app:open-update-file', () => updater.openDownloadedFile());
  handle('environment:logs', () => diagnostics.logs());
  handle('environment:port', () => diagnostics.switchPort());
  handle('environment:copy', async () => {
    const address = `http://127.0.0.1:${sidecar.snapshot().port}`;
    await clipboard.writeText(address);
    return address;
  });
  handle('environment:folder', async (kind) => {
    const directory = kind === 'resources' ? resources : kind === 'data' ? resolveDataDir() : null;
    if (!directory) throw Error('目录选项无效');
    const error = await shell.openPath(directory);
    if (error) throw Error('无法打开目录，请检查权限');
  });

  let repairing = false;
  handle('environment:repair', async (kind) => {
    if (!['python', 'assets', 'plugin'].includes(kind)) throw Error('修复项目无效');
    if (repairing) throw Error('资源修复正在进行');
    repairing = true;
    try {
      const result = await dialog.showOpenDialog(win, {
        title: '选择同版本完整离线包目录（包含 resources 文件夹）',
        properties: ['openDirectory'],
      });
      if (result.canceled || !result.filePaths.length) return { canceled: true };
      return {
        ...(await repairResources({ kind, source: result.filePaths[0], resources, sidecar, hub })),
        canceled: false,
      };
    } finally {
      repairing = false;
    }
  });

  handle('plugin:install', (value) => zotero.install(value));
  handle('plugin:launch', (id) => zotero.launch(id));
  handle('plugin:show', async () => {
    await fs.access(zotero.file);
    shell.showItemInFolder(zotero.file);
  });

  let exporting = false;
  handle('environment:export', async () => {
    if (exporting) throw Error('诊断包正在导出，请稍候');
    exporting = true;
    try {
      const result = await dialog.showSaveDialog(win, {
        title: '导出脱敏诊断包',
        defaultPath: path.join(
          app.getPath('downloads'),
          'IKUN-diagnostics-' + new Date().toISOString().replace(/[:.]/g, '-') + '.zip',
        ),
        filters: [{ name: '诊断压缩包', extensions: ['zip'] }],
      });
      if (result.canceled || !result.filePath) return { canceled: true };
      const file = result.filePath.toLowerCase().endsWith('.zip')
        ? result.filePath
        : result.filePath + '.zip';
      const output = await diagnostics.exportTo(file, {
        version: app.getVersion(),
        electron: process.versions.electron,
        node: process.versions.node,
      });
      shell.showItemInFolder(output.file);
      return { ...output, canceled: false };
    } finally {
      exporting = false;
    }
  });

  const setDataDir = (nextDir) => {
    zotero.dataDir = nextDir;
    diagnostics.dataDir = nextDir;
  };

  return { zotero, diagnostics, upstream, updater, setDataDir };
}

module.exports = { registerEnvironment };
