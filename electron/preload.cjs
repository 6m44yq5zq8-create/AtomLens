const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('atomlensDesktop', {
  isElectron: true,
  platform: process.platform,
  arch: process.arch,
  getRuntimeInfo: () => ipcRenderer.invoke('app:getRuntimeInfo'),
  checkForUpdates: () => ipcRenderer.invoke('updater:check'),
  downloadUpdate: (assetUrl, fileName) => ipcRenderer.invoke('updater:download', { assetUrl, fileName }),
  installOrOpenUpdate: (filePath) => ipcRenderer.invoke('updater:install', filePath),
  revealInFolder: (filePath) => ipcRenderer.invoke('updater:reveal', filePath),
  openExternal: (url) => ipcRenderer.invoke('app:openExternal', url),
  onUpdateProgress: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('updater:progress', handler);
    return () => ipcRenderer.removeListener('updater:progress', handler);
  },
  onOpenUpdateDialog: (callback) => {
    const handler = () => callback();
    ipcRenderer.on('updater:openDialog', handler);
    return () => ipcRenderer.removeListener('updater:openDialog', handler);
  },
});
