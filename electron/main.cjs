const { app, BrowserWindow, Menu, ipcMain, nativeTheme, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const { registerUpdaterIpc } = require('./updater.cjs');

// Linux desktop compatibility: auto Wayland/X11 Ozone selection & AppImage userns safety
if (process.platform === 'linux') {
  app.commandLine.appendSwitch('ozone-platform-hint', 'auto');
  if (process.env.APPIMAGE) {
    app.commandLine.appendSwitch('no-sandbox');
  }
}

app.setName('AtomLens');

let mainWindow = null;

function isSafeExternalUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function setupApplicationMenu(getWindow) {
  if (process.platform !== 'darwin') {
    Menu.setApplicationMenu(null);
    return;
  }

  const triggerUpdateDialog = () => {
    const win = getWindow() || createWindow();
    if (win.isMinimized()) win.restore();
    win.focus();
    const send = () => {
      if (!win.isDestroyed()) win.webContents.send('updater:openDialog');
    };
    if (win.webContents.isLoading()) {
      win.webContents.once('did-finish-load', send);
    } else {
      send();
    }
  };

  const template = [
    {
      label: app.name,
      submenu: [
        { role: 'about', label: '关于 AtomLens' },
        { label: '检查更新…', click: triggerUpdateDialog },
        { type: 'separator' },
        { role: 'services' },
        { type: 'separator' },
        { role: 'hide', label: '隐藏 AtomLens' },
        { role: 'hideOthers', label: '隐藏其他' },
        { role: 'unhide', label: '显示全部' },
        { type: 'separator' },
        { role: 'quit', label: '退出 AtomLens' },
      ],
    },
    {
      label: '文件',
      submenu: [{ role: 'close', label: '关闭窗口' }],
    },
    {
      label: '编辑',
      submenu: [
        { role: 'undo', label: '撤销' },
        { role: 'redo', label: '重做' },
        { type: 'separator' },
        { role: 'cut', label: '剪切' },
        { role: 'copy', label: '拷贝' },
        { role: 'paste', label: '粘贴' },
        { role: 'selectAll', label: '全选' },
      ],
    },
    {
      label: '视图',
      submenu: [
        { role: 'reload', label: '重新加载' },
        { role: 'togglefullscreen', label: '进入全屏幕' },
      ],
    },
    {
      label: '窗口',
      submenu: [
        { role: 'minimize', label: '最小化' },
        { role: 'zoom', label: '缩放' },
        { type: 'separator' },
        { role: 'front', label: '前置全部窗口' },
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow() {
  const iconPng = path.join(__dirname, '..', 'build', 'icon.png');
  const isMac = process.platform === 'darwin';

  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    title: 'AtomLens',
    icon: !isMac && fs.existsSync(iconPng) ? iconPng : undefined,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#10141c' : '#eef2f6',
    autoHideMenuBar: !isMac,
    titleBarStyle: isMac ? 'hiddenInset' : 'default',
    trafficLightPosition: isMac ? { x: 18, y: 26 } : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  if (!isMac) {
    win.setMenuBarVisibility(false);
  }

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isSafeExternalUrl(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null;
  });

  const devUrl = process.env.ATOMLENS_DEV_URL;
  if (devUrl) {
    win.loadURL(devUrl);
  } else {
    win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow = win;
  return win;
}

app.whenReady().then(() => {
  ipcMain.handle('app:getRuntimeInfo', () => ({
    isElectron: true,
    platform: process.platform,
    arch: process.arch,
    appVersion: app.getVersion(),
  }));

  ipcMain.handle('app:openExternal', (_event, url) => {
    if (isSafeExternalUrl(url)) {
      return shell.openExternal(url);
    }
    return false;
  });

  registerUpdaterIpc(ipcMain, () => mainWindow);
  setupApplicationMenu(() => mainWindow);
  createWindow();

  nativeTheme.on('updated', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setBackgroundColor(nativeTheme.shouldUseDarkColors ? '#10141c' : '#eef2f6');
    }
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
