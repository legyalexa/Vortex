const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('vortexDesktop', {
  isElectron: true,
  platform: process.platform,
  getDesktopSources: () => ipcRenderer.invoke('vortex:get-desktop-sources'),
});
