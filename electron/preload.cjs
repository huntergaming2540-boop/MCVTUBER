const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('blockrigDesktop', {
  isDesktopApp: true,
  platform: process.platform,
  minimize: () => ipcRenderer.send('window:minimize'),
  toggleMaximize: () => ipcRenderer.send('window:toggle-maximize'),
  close: () => ipcRenderer.send('window:close'),
  setTransparentStreamMode: (enabled) =>
    ipcRenderer.send('window:set-transparent-stream', Boolean(enabled)),
});
