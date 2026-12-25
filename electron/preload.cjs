// 向主窗口暴露受限白名单桌面能力；渲染进程不直接访问 Node、Shell 或任意本地路径。
const { contextBridge, ipcRenderer } = require('electron');

function subscribe(channel, callback) {
  const listener = (_event, value) => callback(value);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

contextBridge.exposeInMainWorld(
  'desktop',
  Object.freeze({
    windowControl: (action) => ipcRenderer.invoke('window:control', action),
    getWindowMaximized: () => ipcRenderer.invoke('window:maximized'),
    onWindowMaximized: (callback) => subscribe('window:maximized', callback),
    copyText: (text) => ipcRenderer.invoke('clipboard:copy', text),
    openExternal: (url) => ipcRenderer.invoke('external:open', url),
    getSystem: () => ipcRenderer.invoke('system:get'),
    getEngine: () => ipcRenderer.invoke('engine:get'),
    getEnvironment: () => ipcRenderer.invoke('environment:get'),
    runDiagnostics: () => ipcRenderer.invoke('environment:check'),
    cancelDiagnostics: () => ipcRenderer.invoke('environment:check-cancel'),
    onDiagnosticsProgress: (callback) => subscribe('environment:check-progress', callback),
    checkUpstream: (options) => ipcRenderer.invoke('environment:check-upstream', options),
    getAppUpdate: () => ipcRenderer.invoke('app:update-state'),
    checkAppUpdate: (options) => ipcRenderer.invoke('app:check-update', options),
    downloadAppUpdate: () => ipcRenderer.invoke('app:download-update'),
    cancelAppUpdate: () => ipcRenderer.invoke('app:cancel-update'),
    installAppUpdate: () => ipcRenderer.invoke('app:install-update'),
    openAppUpdateFile: () => ipcRenderer.invoke('app:open-update-file'),
    onAppUpdateProgress: (callback) => subscribe('app:update-progress', callback),
    getRecentLogs: () => ipcRenderer.invoke('environment:logs'),
    exportDiagnostics: () => ipcRenderer.invoke('environment:export'),
    switchFreePort: () => ipcRenderer.invoke('environment:port'),
    copyAddress: () => ipcRenderer.invoke('environment:copy'),
    openEnvironmentFolder: (kind) => ipcRenderer.invoke('environment:folder', kind),
    repairResources: (kind) => ipcRenderer.invoke('environment:repair', kind),
    installPlugin: (value) => ipcRenderer.invoke('plugin:install', value),
    launchZotero: (id) => ipcRenderer.invoke('plugin:launch', id),
    getActivity: () => ipcRenderer.invoke('backend:activity'),
    getSettings: () => ipcRenderer.invoke('settings:get'),
    updateSettings: (value) => ipcRenderer.invoke('settings:update', value),
    openOutput: (id) => ipcRenderer.invoke('output:open', id),
    clearCache: () => ipcRenderer.invoke('cache:clear'),
    preview: () => ipcRenderer.invoke('preview:start'),
    pendingRecord: () => ipcRenderer.invoke('record:pending'),
    onActivity: (callback) => subscribe('backend:changed', callback),
    onSettings: (callback) => subscribe('settings:changed', callback),
    onRecord: (callback) => subscribe('record:focus', callback),
    onError: (callback) => subscribe('desktop:error', callback),
    cancelTask: (id) => ipcRenderer.invoke('backend:cancel', id),
    startEngine: () => ipcRenderer.invoke('engine:start'),
    stopEngine: () => ipcRenderer.invoke('engine:stop'),
    restartEngine: () => ipcRenderer.invoke('engine:restart'),
    setPort: (port) => ipcRenderer.invoke('engine:port', port),
    openLogs: () => ipcRenderer.invoke('logs:open'),
    showPlugin: () => ipcRenderer.invoke('plugin:show'),
    onEngine: (callback) => subscribe('engine:changed', callback),
    onSystem: (callback) => subscribe('system:changed', callback),
  }),
);
