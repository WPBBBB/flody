const { app, BrowserWindow, shell, session } = require('electron');

const APP_URL = 'https://flody.vercel.app';
const APP_ORIGIN = new URL(APP_URL).origin;
const APP_SESSION_PARTITION = 'persist:flody';
const TRUSTED_EXTERNAL_HOSTS = new Set(['flody.vercel.app', 'cincpqvkutznwmqqvtwd.supabase.co', 'ltzzubrxyjakciafevlu.supabase.co']);

app.setName('Flody');
app.setAppUserModelId('iq.flody.desktop');

function isAppUrl(value) {
  try {
    return new URL(value).origin === APP_ORIGIN;
  } catch {
    return false;
  }
}

function openTrustedExternal(value) {
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && TRUSTED_EXTERNAL_HOSTS.has(url.hostname)) {
      void shell.openExternal(url.toString());
    }
  } catch {
    // Ignore malformed or untrusted destinations.
  }
}

function createWindow() {
  const window = new BrowserWindow({
    width: 1360,
    height: 900,
    minWidth: 360,
    minHeight: 560,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#101312',
    icon: `${app.getAppPath()}/build/flody.ico`,
    webPreferences: {
      partition: APP_SESSION_PARTITION,
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
    },
  });

  window.once('ready-to-show', () => window.show());
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (isAppUrl(url)) {
      void window.loadURL(url);
    } else {
      openTrustedExternal(url);
    }
    return { action: 'deny' };
  });
  window.webContents.on('will-navigate', (event, url) => {
    if (!isAppUrl(url)) event.preventDefault();
  });
  window.webContents.on('will-redirect', (event, url) => {
    if (!isAppUrl(url)) event.preventDefault();
  });

  void window.loadURL(APP_URL);
}

app.whenReady().then(() => {
  session.fromPartition(APP_SESSION_PARTITION).setPermissionRequestHandler((_webContents, _permission, callback) => callback(false));
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
