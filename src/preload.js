const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('host', {
  getShot: () => ipcRenderer.invoke('get-shot'),
  sfx: () => ipcRenderer.invoke('sfx'),
  captureExcluded: () => ipcRenderer.invoke('capture-excluded'),
  savePng: (bytes) => ipcRenderer.invoke('save-png', bytes),
  snap: (name) => ipcRenderer.invoke('snap', name),
  log: (msg) => ipcRenderer.send('log', String(msg)),
  quit: (code) => ipcRenderer.send('quit', code),
});
