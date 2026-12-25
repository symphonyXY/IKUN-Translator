const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('pill',Object.freeze({
  get:()=>ipcRenderer.invoke('pill:get'),
  onChange:callback=>{const listener=(_event,value)=>callback(value);ipcRenderer.on('pill:changed',listener);return()=>ipcRenderer.removeListener('pill:changed',listener);},
  open:()=>ipcRenderer.invoke('pill:open'),
  drag:(phase,point)=>ipcRenderer.invoke('pill:drag',{phase,point})
}));
