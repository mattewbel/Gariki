const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('pt', {
  call: (name, ...a) => ipcRenderer.invoke(name, ...a),
  on: (name, f) => ipcRenderer.on(name, (_e, ...a) => f(...a)),
});
