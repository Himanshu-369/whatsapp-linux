const {
  app,
  BrowserWindow,
  WebContentsView,
  Menu,
  Tray,
  shell,
  session,
  ipcMain,
  nativeTheme,
  Notification,
  dialog,
  desktopCapturer
} = require('electron');
const path = require('path');
const fs = require('fs');
const { buildMacIcons } = require('./mac-icons');

// User settings toggled from the tray menu
const SETTINGS_PATH = path.join(app.getPath('userData'), 'settings.json');
let settings = { muted: false, autostart: false, lowMemory: false, theme: true, macIcons: false, zoom: 100 };
try {
  settings = { ...settings, ...JSON.parse(fs.readFileSync(SETTINGS_PATH, 'utf8')) };
} catch (e) {}
const saveSettings = () => {
  try { fs.writeFileSync(SETTINGS_PATH, JSON.stringify(settings)); } catch (e) {}
};

// Started from login autostart (or by hand with --hidden): stay in the tray
const startHidden = process.argv.includes('--hidden');

// Append essential Chromium command-line switches for WebRTC and Audio
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('enable-features', 'WebRTCPipeWireCapturer');
// Smaller GPU tile / image caches, ~15% less memory at a small rendering cost
if (settings.lowMemory) app.commandLine.appendSwitch('enable-low-end-device-mode');
// Cap the HTTP cache (Chromium evicts oldest entries past this); default grows to several hundred MB
app.commandLine.appendSwitch('disk-cache-size', String(100 * 1024 * 1024));

// Enforce single instance lock
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
  process.exit(0);
}

let mainWindow = null;
// WhatsApp's webContents: its own view below the title bar (themed) or the window's (plain)
let wa = null;
const TITLEBAR_HEIGHT = 36;
let tray = null;
let isQuitting = false;
let unreadCount = 0;
let notifiedTrayOnce = false;

// Path to assets
const ASSETS_DIR = path.join(__dirname, '..', 'assets');
const ICONS_DIR = path.join(ASSETS_DIR, 'icons');
const ICON_PATH = path.join(ICONS_DIR, 'icon.png');
const TRAY_NORMAL = path.join(ICONS_DIR, 'tray.png');
const TRAY_UNREAD = path.join(ICONS_DIR, 'tray-unread.png');

// Modern realistic Chrome User-Agent matching desktop capabilities for WebRTC calls
const CHROME_VERSION = process.versions.chrome || '134.0.0.0';
const USER_AGENT = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${CHROME_VERSION} Safari/537.36`;
app.userAgentFallback = USER_AGENT;

const WA_URL = 'https://web.whatsapp.com/';

const WA_PREFERENCES = {
  partition: 'persist:whatsapp',
  preload: path.join(__dirname, 'preload.js'),
  contextIsolation: true,
  nodeIntegration: false,
  nodeIntegrationInWorker: false,
  nodeIntegrationInSubFrames: false,
  sandbox: true,
  webSecurity: true,
  allowRunningInsecureContent: false,
  navigateOnDragDrop: false,
  spellcheck: true
};

function createMainWindow() {
  const windowStatePath = path.join(app.getPath('userData'), 'window-state.json');
  let bounds = { width: 1200, height: 800 };

  try {
    if (fs.existsSync(windowStatePath)) {
      const saved = JSON.parse(fs.readFileSync(windowStatePath, 'utf8'));
      if (saved.width && saved.height) {
        bounds = saved;
      }
    }
  } catch (e) {
    console.error('Failed to load window bounds:', e);
  }

  mainWindow = new BrowserWindow({
    ...bounds,
    minWidth: 700,
    minHeight: 500,
    title: 'WhatsApp',
    icon: ICON_PATH,
    show: false,
    autoHideMenuBar: true,
    // Personal theme: frameless transparent window (the CSD frame is square). The window itself shows
    // titlebar.html; WhatsApp gets its own view underneath, so its overlays never sit below the bar.
    ...(settings.theme ? {
      transparent: true,
      backgroundColor: '#00000000',
      frame: false,
      webPreferences: { preload: path.join(__dirname, 'titlebar-preload.js'), contextIsolation: true, sandbox: true }
    } : {
      backgroundColor: nativeTheme.shouldUseDarkColors ? '#0b0d0f' : '#eceff3',
      webPreferences: WA_PREFERENCES
    })
  });

  if (settings.theme) {
    const view = new WebContentsView({ webPreferences: WA_PREFERENCES });
    view.setBackgroundColor('#00000000'); // page rounds its own bottom corners (theme.css)
    mainWindow.contentView.addChildView(view);
    // Fullscreen (e.g. a video) gives WhatsApp the whole window, title bar hidden
    const layout = () => {
      const { width, height } = mainWindow.getContentBounds();
      const top = mainWindow.isFullScreen() ? 0 : TITLEBAR_HEIGHT;
      view.setBounds({ x: 0, y: top, width, height: height - top });
    };
    layout();
    for (const ev of ['resize', 'enter-full-screen', 'leave-full-screen']) mainWindow.on(ev, layout);
    mainWindow.on('focus', () => wa.focus());
    mainWindow.loadFile(path.join(__dirname, 'titlebar.html'));
    wa = view.webContents;
    wa.on('page-title-updated', (event, title) => {
      mainWindow.setTitle(title);
      mainWindow.webContents.send('title', title);
    });
  } else {
    wa = mainWindow.webContents;
  }

  if (bounds.maximized) mainWindow.maximize();

  // Save window bounds once on hide/close instead of a disk write per pixel of resize/move
  const saveBounds = () => {
    try {
      fs.writeFileSync(windowStatePath, JSON.stringify({
        ...mainWindow.getNormalBounds(),
        maximized: mainWindow.isMaximized()
      }));
    } catch (e) {}
  };
  mainWindow.on('hide', saveBounds);
  mainWindow.on('show', updateTrayMenu);
  // Square corners when maximized/fullscreen, rounded otherwise
  const sendShape = () => {
    const square = mainWindow.isMaximized() || mainWindow.isFullScreen();
    wa.send('window-shape', square);
    if (wa !== mainWindow.webContents) mainWindow.webContents.send('window-shape', square);
  };
  for (const ev of ['maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen']) mainWindow.on(ev, sendShape);
  wa.on('did-finish-load', sendShape);
  mainWindow.webContents.on('did-finish-load', sendShape);
  mainWindow.on('hide', updateTrayMenu);

  // Set User-Agent
  wa.setUserAgent(USER_AGENT);

  // Security: Handle navigation inside WhatsApp
  wa.on('will-navigate', (event, url) => {
    try {
      const parsedUrl = new URL(url);
      if (parsedUrl.hostname !== 'web.whatsapp.com') {
        event.preventDefault();
        if (['http:', 'https:'].includes(parsedUrl.protocol)) {
          shell.openExternal(url);
        }
      }
    } catch (e) {
      event.preventDefault();
    }
  });

  // Handle new window / popups:
  // Allow internal WhatsApp windows (call dialogs, auxiliary views) to open in native Electron windows;
  // Route external links (clicked in chats) securely to the user's default browser.
  wa.setWindowOpenHandler(({ url }) => {
    try {
      if (!url || url === 'about:blank') {
        return {
          action: 'allow',
          overrideBrowserWindowOptions: {
            icon: ICON_PATH,
            autoHideMenuBar: true,
            webPreferences: {
              partition: 'persist:whatsapp',
              preload: path.join(__dirname, 'preload.js'),
              contextIsolation: true,
              sandbox: true
            }
          }
        };
      }
      const parsedUrl = new URL(url);
      if (parsedUrl.hostname === 'web.whatsapp.com') {
        return {
          action: 'allow',
          overrideBrowserWindowOptions: {
            icon: ICON_PATH,
            autoHideMenuBar: true,
            webPreferences: {
              partition: 'persist:whatsapp',
              preload: path.join(__dirname, 'preload.js'),
              contextIsolation: true,
              sandbox: true
            }
          }
        };
      }
      if (['http:', 'https:'].includes(parsedUrl.protocol)) {
        shell.openExternal(url);
      }
    } catch (e) {}
    return { action: 'deny' };
  });

  wa.on('did-create-window', (childWindow) => {
    childWindow.webContents.setUserAgent(USER_AGENT);
  });

  // Handle Close Button: Minimize to system tray
  mainWindow.on('close', (event) => {
    saveBounds();
    if (!isQuitting) {
      event.preventDefault();
      mainWindow.hide();

      if (!notifiedTrayOnce && Notification.isSupported()) {
        notifiedTrayOnce = true;
        new Notification({
          title: 'WhatsApp',
          body: 'WhatsApp is running in the background. Use the tray icon to open or quit.',
          icon: ICON_PATH
        }).show();
      }
    }
  });

  // Keyboard shortcuts (frameless window has no menu bar; preventDefault also stops menu accelerators)
  const onKey = (event, input) => {
    if (input.type !== 'keyDown') return;
    const ctrl = input.control || input.meta;
    const k = input.key.toLowerCase();
    const shortcut =
      k === 'f12' ? () => wa.toggleDevTools() :
      !ctrl ? null :
      k === ',' ? openPreferences :
      k === 'q' ? () => { isQuitting = true; app.quit(); } :
      k === 'w' ? () => mainWindow.hide() :
      k === 'r' ? () => (input.shift ? wa.reloadIgnoringCache() : wa.reload()) :
      (k === '=' || k === '+') ? () => stepZoom(10) :
      k === '-' ? () => stepZoom(-10) :
      k === '0' ? () => setSetting('zoom', 100) :
      null;
    if (shortcut) {
      shortcut();
      event.preventDefault();
    }
  };
  wa.on('before-input-event', onKey);
  if (wa !== mainWindow.webContents) mainWindow.webContents.on('before-input-event', onKey);
  wa.on('did-finish-load', () => wa.setZoomFactor(settings.zoom / 100));

  // Forward our own VoIP logs to terminal
  wa.on('console-message', ({ message }) => {
    if (message && message.includes('[WhatsApp Linux]')) {
      console.log(`[Renderer] ${message}`);
    }
  });

  // Show window when ready (unless launched hidden into the tray). Themed: as soon as the title bar
  // page paints; it draws a splash under WhatsApp's view until WhatsApp's own page covers it.
  mainWindow.once('ready-to-show', () => { if (!startHidden) mainWindow.show(); });

  // Boot recovery: a network error at launch used to leave a blank/stuck window. Retry failed loads
  // with backoff; and if WhatsApp's loading screen never clears, reload once.
  let retryDelay = 2000;
  wa.on('did-fail-load', (event, code, desc, url, isMainFrame) => {
    if (!isMainFrame || code === -3) return; // -3 = aborted (normal on reload/navigation)
    console.warn(`[Boot] load failed (${desc}), retrying in ${retryDelay / 1000}s`);
    setTimeout(() => wa.loadURL(WA_URL, { userAgent: USER_AGENT }), retryDelay);
    retryDelay = Math.min(retryDelay * 2, 30000);
  });
  let bootReady = false;
  let watchdogUsed = false;
  ipcMain.removeAllListeners('wa-ready');
  ipcMain.on('wa-ready', () => { bootReady = true; retryDelay = 2000; });
  wa.on('did-finish-load', () => {
    bootReady = false;
    setTimeout(() => {
      if (bootReady || watchdogUsed || wa.isDestroyed()) return;
      watchdogUsed = true;
      console.warn('[Boot] still loading after 60s, reloading once');
      wa.reload();
    }, 60000);
  });

  wa.loadURL(WA_URL, { userAgent: USER_AGENT });
}

// XDG autostart entry; launches hidden into the tray at login
const AUTOSTART_PATH = path.join(app.getPath('appData'), 'autostart', 'whatsapp-linux.desktop');
function setAutostart(enabled) {
  try {
    if (enabled) {
      // APPIMAGE is set by the AppImage runtime; unpacked/dev runs fall back to the binary (+ app path)
      const exec = process.env.APPIMAGE
        ? `"${process.env.APPIMAGE}"`
        : `"${process.execPath}"${app.isPackaged ? '' : ` "${app.getAppPath()}"`}`;
      fs.mkdirSync(path.dirname(AUTOSTART_PATH), { recursive: true });
      fs.writeFileSync(AUTOSTART_PATH, [
        '[Desktop Entry]',
        'Type=Application',
        'Name=WhatsApp Linux',
        `Exec=${exec} --no-sandbox --hidden`,
        'Icon=whatsapp-linux',
        'X-GNOME-Autostart-enabled=true',
        ''
      ].join('\n'));
    } else {
      fs.rmSync(AUTOSTART_PATH, { force: true });
    }
  } catch (e) {
    console.error('Failed to update autostart:', e);
  }
}

function relaunch() {
  // Inside an AppImage execPath lives on a mount that vanishes on quit, relaunch the image itself
  app.relaunch(process.env.APPIMAGE ? { execPath: process.env.APPIMAGE, args: process.argv.slice(1) } : undefined);
  isQuitting = true;
  app.quit();
}

function setSetting(key, value) {
  settings[key] = value;
  saveSettings();
  if (key === 'autostart') setAutostart(value);
  if (mainWindow) {
    if (key === 'zoom') wa.setZoomFactor(value / 100);
    if (key === 'macIcons') wa.send('mac-icons', value);
  }
  updateTrayMenu();
}

function toggleSetting(key) {
  setSetting(key, !settings[key]);
}

function stepZoom(delta) {
  setSetting('zoom', Math.min(200, Math.max(50, settings.zoom + delta)));
}

// Preferences window (src/settings.html); one instance, reused
let prefsWindow = null;
function openPreferences() {
  if (prefsWindow) return prefsWindow.focus();
  prefsWindow = new BrowserWindow({
    width: 460,
    height: 680,
    useContentSize: true,
    resizable: false,
    minimizable: false,
    maximizable: false,
    title: 'Preferences',
    icon: ICON_PATH,
    autoHideMenuBar: true,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#111316' : '#f4f6f8',
    webPreferences: {
      preload: path.join(__dirname, 'settings-preload.js'),
      contextIsolation: true,
      sandbox: true
    }
  });
  prefsWindow.setMenu(null);
  prefsWindow.loadFile(path.join(__dirname, 'settings.html'));
  prefsWindow.on('closed', () => { prefsWindow = null; });
}

function createTray() {
  if (!fs.existsSync(TRAY_NORMAL)) return;

  tray = new Tray(TRAY_NORMAL);
  tray.setToolTip('WhatsApp Linux');
  updateTrayMenu();

  tray.on('click', () => {
    toggleMainWindow();
  });
}

// Rebuilt on show/hide/unread/setting change so labels never go stale
function updateTrayMenu() {
  if (!tray) return;
  tray.setContextMenu(Menu.buildFromTemplate([
      {
        label: mainWindow && mainWindow.isVisible() ? 'Hide WhatsApp' : 'Open WhatsApp',
        click: () => toggleMainWindow()
      },
      { type: 'separator' },
      {
        label: `Unread Messages: ${unreadCount}`,
        enabled: false
      },
      {
        label: 'Mute Notifications',
        type: 'checkbox',
        checked: settings.muted,
        click: () => toggleSetting('muted')
      },
      {
        label: 'Preferences…',
        click: () => openPreferences()
      },
      { type: 'separator' },
      {
        label: 'Reload',
        click: () => {
          if (wa) wa.reload();
        }
      },
      {
        label: 'Clear Cache & Reset',
        click: async () => {
          const res = await dialog.showMessageBox(mainWindow, {
            type: 'warning',
            buttons: ['Cancel', 'Clear & Restart'],
            defaultId: 0,
            title: 'Clear WhatsApp Cache',
            message: 'Are you sure you want to clear cached data? You may need to scan the QR code again.'
          });
          if (res.response === 1) {
            const ses = session.fromPartition('persist:whatsapp');
            await ses.clearStorageData();
            wa.reload();
          }
        }
      },
      { type: 'separator' },
      {
        label: 'About WhatsApp for Linux',
        click: () => showAboutDialog()
      },
      {
        label: 'Quit WhatsApp',
        accelerator: 'CommandOrControl+Q',
        click: () => {
          isQuitting = true;
          app.quit();
        }
      }
  ]));
}

function toggleMainWindow() {
  if (!mainWindow) {
    createMainWindow();
    return;
  }
  if (mainWindow.isVisible()) {
    if (mainWindow.isFocused()) {
      mainWindow.hide();
    } else {
      mainWindow.focus();
    }
  } else {
    mainWindow.show();
    mainWindow.focus();
  }
}

function showAboutDialog() {
  dialog.showMessageBox(mainWindow || null, {
    type: 'info',
    title: 'About WhatsApp Linux',
    message: `WhatsApp Linux ${app.getVersion()}`,
    detail: `Unofficial desktop client for WhatsApp Web. Not affiliated with WhatsApp or Meta.\n\nElectron ${process.versions.electron} · Chromium ${process.versions.chrome}\n\nhttps://github.com/Himanshu-369/whatsapp-linux`,
    icon: ICON_PATH,
    buttons: ['OK']
  });
}

// App lifecycle
// `whatsapp --preferences` (also the launcher's right-click action) opens Preferences
app.on('second-instance', (event, argv) => {
  if (argv.includes('--preferences')) return openPreferences();
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    if (!mainWindow.isVisible()) mainWindow.show();
    mainWindow.focus();
  }
});

app.whenReady().then(() => {
  const ses = session.fromPartition('persist:whatsapp');
  ses.setUserAgent(USER_AGENT);

  // WhatsApp ships new JS almost daily and compiled code for old builds is never evicted
  // (was ~500 MB). Drop it weekly; the next launch recompiles once, slightly slower.
  const WEEK = 7 * 24 * 60 * 60 * 1000;
  if (!(Date.now() - (settings.codeCacheClearedAt || 0) < WEEK)) {
    ses.clearCodeCaches({}).then(() => setSetting('codeCacheClearedAt', Date.now())).catch(() => {});
  }
  if (typeof ses.setWebRTCIPHandlingPolicy === 'function') {
    ses.setWebRTCIPHandlingPolicy('default');
  }
  if (typeof ses.setDevicePermissionHandler === 'function') {
    ses.setDevicePermissionHandler((details) => details.origin === 'https://web.whatsapp.com');
  }

  // Intercept request headers to stage Windows Client Hints
  ses.webRequest.onBeforeSendHeaders((details, callback) => {
    details.requestHeaders['Sec-CH-UA-Platform'] = '"Windows"';
    details.requestHeaders['Sec-CH-UA-Platform-Version'] = '"15.0.0"';
    callback({ requestHeaders: details.requestHeaders });
  });

  // Allowed permissions for WhatsApp Web (Calling, Media, Notifications, Screen Share)
  const ALLOWED_PERMISSIONS = [
    'notifications',
    'media',
    'audio-capture',
    'video-capture',
    'speaker-selection',
    'display-capture',
    'fullscreen',
    'window-management',
    'window-placement',
    'mediaKeySystem',
    'persistent-storage',
    'background-sync'
  ];

  ses.setPermissionRequestHandler((webContents, permission, callback, details) => {
    const requestingUrl = details.requestingUrl || (webContents && !webContents.isDestroyed() ? webContents.getURL() : '');
    try {
      if (!requestingUrl || requestingUrl === 'about:blank') {
        if (ALLOWED_PERMISSIONS.includes(permission)) return callback(true);
      }
      const parsedUrl = new URL(requestingUrl);
      if (parsedUrl.hostname === 'web.whatsapp.com') {
        if (ALLOWED_PERMISSIONS.includes(permission)) {
          return callback(true);
        }
      }
    } catch (e) {}
    callback(false);
  });

  ses.setPermissionCheckHandler((webContents, permission, origin, details) => {
    try {
      if (!origin || origin === 'null' || origin.startsWith('blob:')) {
        return ALLOWED_PERMISSIONS.includes(permission);
      }
      const parsedUrl = new URL(origin);
      if (parsedUrl.hostname === 'web.whatsapp.com') {
        return ALLOWED_PERMISSIONS.includes(permission);
      }
    } catch (e) {}
    return false;
  });

  // Screen sharing support during video calls
  if (ses.setDisplayMediaRequestHandler) {
    ses.setDisplayMediaRequestHandler((request, callback) => {
      desktopCapturer.getSources({ types: ['screen', 'window'] }).then((sources) => {
        if (sources.length > 0) {
          callback({ video: sources[0] });
        } else {
          callback({});
        }
      }).catch(() => callback({}));
    });
  }

  // Native Application Menu
  const menuTemplate = [
    {
      label: 'Application',
      submenu: [
        {
          label: 'About WhatsApp',
          click: () => showAboutDialog()
        },
        {
          label: 'Preferences…',
          accelerator: 'CommandOrControl+,',
          click: () => openPreferences()
        },
        { type: 'separator' },
        {
          label: 'Hide to Tray',
          accelerator: 'CommandOrControl+W',
          click: () => mainWindow && mainWindow.hide()
        },
        {
          label: 'Quit',
          accelerator: 'CommandOrControl+Q',
          click: () => {
            isQuitting = true;
            app.quit();
          }
        }
      ]
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' }
      ]
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { role: 'toggleDevTools', accelerator: 'CommandOrControl+Shift+I' },
        { type: 'separator' },
        { label: 'Actual Size', accelerator: 'CommandOrControl+0', click: () => setSetting('zoom', 100) },
        { label: 'Zoom In', accelerator: 'CommandOrControl+=', click: () => stepZoom(10) },
        { label: 'Zoom Out', accelerator: 'CommandOrControl+-', click: () => stepZoom(-10) },
        { type: 'separator' },
        { role: 'togglefullscreen' }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(menuTemplate));

  // Warm up DNS + TLS to WhatsApp while the window is still being created
  ses.preconnect({ url: WA_URL, numSockets: 2 });
  ses.preconnect({ url: 'https://static.whatsapp.net/', numSockets: 2 });

  createMainWindow();
  createTray();
  if (process.argv.includes('--preferences')) openPreferences();

  ipcMain.on('show-window', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  });
  ipcMain.on('is-muted', (event) => {
    event.returnValue = settings.muted;
  });

  // Theme CSS with the bundled Inter font inlined (page CSP allows data: fonts, not file:)
  let themeCss = null;
  let macIcons = null;
  ipcMain.handle('get-theme', (event) => {
    if (!macIcons) macIcons = buildMacIcons();
    if (settings.theme && !themeCss) {
      const font = fs.readFileSync(path.join(ASSETS_DIR, 'fonts', 'inter-latin-wght.woff2')).toString('base64');
      themeCss = fs.readFileSync(path.join(__dirname, 'theme.css'), 'utf8')
        .replace('__INTER_WOFF2__', `data:font/woff2;base64,${font}`);
    }
    return {
      css: settings.theme ? themeCss : null,
      icons: macIcons,
      macIcons: settings.macIcons
    };
  });

  const PREF_KEYS = ['muted', 'autostart', 'lowMemory', 'theme', 'macIcons', 'zoom'];
  ipcMain.handle('prefs-get', () => settings);
  ipcMain.handle('prefs-set', (event, key, value) => {
    if (PREF_KEYS.includes(key) && typeof value === typeof settings[key]) setSetting(key, value);
    return settings;
  });
  ipcMain.on('prefs-relaunch', () => relaunch());

  // WA preload reports its header colours so the separate title bar page matches light/dark
  ipcMain.on('theme-colors', (event, colors) => {
    if (mainWindow && wa !== mainWindow.webContents) mainWindow.webContents.send('theme-colors', colors);
  });

  ipcMain.on('window-control', (event, action) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win) return;
    if (action === 'close') win.close(); // main window hides to tray via its close handler
    else if (action === 'minimize') win.minimize();
    else if (action === 'maximize') win.isMaximized() ? win.unmaximize() : win.maximize();
  });

  // IPC: handle unread message badge count from preload
  ipcMain.on('update-unread-count', (event, count) => {
    unreadCount = count;
    updateTrayMenu();
    if (app.setBadgeCount) {
      app.setBadgeCount(count);
    }
    if (tray) {
      if (count > 0 && fs.existsSync(TRAY_UNREAD)) {
        tray.setImage(TRAY_UNREAD);
        tray.setToolTip(`WhatsApp Linux (${count} unread message${count > 1 ? 's' : ''})`);
      } else if (fs.existsSync(TRAY_NORMAL)) {
        tray.setImage(TRAY_NORMAL);
        tray.setToolTip('WhatsApp Linux');
      }
    }
  });
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createMainWindow();
  } else if (mainWindow) {
    mainWindow.show();
  }
});

app.on('before-quit', () => {
  isQuitting = true;
});
