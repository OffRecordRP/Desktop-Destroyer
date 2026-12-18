const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('host', {
  getShot: () => ipcRenderer.invoke('get-shot'),
  savePng: (bytes) => ipcRenderer.invoke('save-png', bytes),
  snap: (name) => ipcRenderer.invoke('snap', name),
  log: (msg) => ipcRenderer.send('log', String(msg)),
  quit: (code) => ipcRenderer.send('quit', code),
});
