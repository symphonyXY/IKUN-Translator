// 菜单渲染器仅可读取菜单、执行已列出的动作或收起浮层。
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('trayMenu', {
  get: () => ipcRenderer.invoke('tray-menu:get'),
  activate: (id) => ipcRenderer.invoke('tray-menu:action', id),
  close: () => ipcRenderer.invoke('tray-menu:close'),
  onChange: (callback) => {
    const listener = (_event, value) => callback(value);
    ipcRenderer.on('tray-menu:changed', listener);
    return () => ipcRenderer.removeListener('tray-menu:changed', listener);
  },
});
