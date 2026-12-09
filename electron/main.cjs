const { app, BrowserWindow, ipcMain, session } = require('electron');
const fs = require('fs');
const http = require('http');
const path = require('path');

const DIST_DIR = path.resolve(__dirname, '..', 'dist');
const PREFERRED_PORT = 41731;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.webm': 'video/webm',
};

let staticServer = null;
let mainWindow = null;

function startLocalDistServer() {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
      let pathname = decodeURIComponent(reqUrl.pathname);
      if (pathname === '/') pathname = '/index.html';

      const targetPath = path.resolve(DIST_DIR, '.' + pathname);
      const isInsideDist =
        targetPath === DIST_DIR || targetPath.startsWith(DIST_DIR + path.sep);

      const finalPath =
        isInsideDist && fs.existsSync(targetPath) && fs.statSync(targetPath).isFile()
          ? targetPath
          : path.join(DIST_DIR, 'index.html');

      const ext = path.extname(finalPath).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': 'no-cache',
      });
      fs.createReadStream(finalPath).pipe(res);
    });

    server.on('error', (err) => {
      if (err && err.code === 'EADDRINUSE') {
        server.listen(0, '127.0.0.1', () => {
          const addr = server.address();
          resolve({ server, port: addr.port });
        });
      } else {
        reject(err);
      }
    });

    server.listen(PREFERRED_PORT, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: addr.port });
    });
  });
}

async function createMainWindow() {
  const { server, port } = await startLocalDistServer();
  staticServer = server;
  const appOrigin = `http://127.0.0.1:${port}`;

  // Allow webcam & microphone for real-time MediaPipe tracking & lip-sync on our local app origin
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    const url = webContents.getURL();
    if (url.startsWith(appOrigin) && (permission === 'media' || permission === 'fullscreen')) {
      callback(true);
      return;
    }
    callback(false);
  });

  // Frameless transparent window enables true 100% transparent character overlay in Stream Mode
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    title: 'BlockRig Studio',
    frame: false,
    transparent: true,
    hasShadow: true,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow = win;
  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null;
  });

  await win.loadURL(appOrigin);
}

ipcMain.on('window:minimize', () => {
  mainWindow?.minimize();
});

ipcMain.on('window:toggle-maximize', () => {
  if (!mainWindow) return;
  if (mainWindow.isMaximized()) {
    mainWindow.unmaximize();
  } else {
    mainWindow.maximize();
  }
});

ipcMain.on('window:close', () => {
  mainWindow?.close();
});

ipcMain.on('window:set-transparent-stream', (_event, enabled) => {
  if (!mainWindow) return;
  const active = Boolean(enabled);
  mainWindow.setHasShadow(!active);
});

// Keep Electron desktop memory lean alongside OBS / TikTok Live Studio
app.commandLine.appendSwitch('disable-http-cache');
app.commandLine.appendSwitch('js-flags', '--max-old-space-size=512');

app.whenReady().then(() => {
  void session.defaultSession.clearCache().catch(() => {});
  void createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      void createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (staticServer) {
    staticServer.close();
    staticServer = null;
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
