const { contextBridge, ipcRenderer, webUtils } = require('electron');
contextBridge.exposeInMainWorld('api', {
  send: (ch, data) => ipcRenderer.send('m:' + ch, data),
  get: () => ipcRenderer.invoke('m:get'),
  ask: (ch, data) => ipcRenderer.invoke('m:' + ch, data),
  on: (ch, fn) => ipcRenderer.on('r:' + ch, (_e, d) => fn(d)),
  pathOf: (file) => webUtils.getPathForFile(file)
});
