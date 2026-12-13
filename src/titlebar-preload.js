const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('titlebar', {
  control: (action) => ipcRenderer.send('window-control', action),
  on: (channel, cb) => {
    if (['title', 'theme-colors', 'window-shape'].includes(channel)) ipcRenderer.on(channel, (event, value) => cb(value));
  }
});
