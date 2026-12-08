const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('blockrigDesktop', {
  isDesktopApp: true,
  platform: process.platform,
});
