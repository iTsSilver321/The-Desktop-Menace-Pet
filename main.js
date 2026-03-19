const { app, BrowserWindow, globalShortcut, ipcMain, screen, clipboard } = require('electron');
const path = require('path');
const { execFile } = require('child_process');

let mainWindow = null;

function createWindow() {
  const primaryDisplay = screen.getPrimaryDisplay();
  const { width, height } = primaryDisplay.workAreaSize;

  mainWindow = new BrowserWindow({
    width: width,
    height: height,
    x: 0,
    y: 0,
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    hasShadow: false,
    resizable: false,
    // focusable must be true for click events (dblclick, contextmenu) to work
    focusable: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  // Make the window click-through by default
  mainWindow.setIgnoreMouseEvents(true, { forward: true });

  // Remove menu bar
  mainWindow.setMenu(null);

  mainWindow.loadFile('index.html');

  // Prevent window from stealing focus on launch
  mainWindow.once('ready-to-show', () => {
    mainWindow.blur();
  });
}

// ─── Helper: Run a PowerShell script ─────────────────────────────────────
function runPsScript(scriptName, args = []) {
  return new Promise((resolve, reject) => {
    const scriptPath = path.join(__dirname, 'scripts', scriptName);
    execFile(
      'powershell',
      ['-ExecutionPolicy', 'Bypass', '-File', scriptPath, ...args],
      { timeout: 5000 },
      (error, stdout, stderr) => {
        if (error) {
          reject(error);
        } else {
          resolve(stdout.trim());
        }
      }
    );
  });
}

// ─── IPC Handlers ────────────────────────────────────────────────────────

// Toggle click-through (renderer calls this on pet hover)
ipcMain.on('set-ignore-mouse-events', (event, ignore, options) => {
  if (mainWindow) {
    mainWindow.setIgnoreMouseEvents(ignore, options || {});
  }
});

// Get screen dimensions
ipcMain.handle('get-screen-size', () => {
  const primaryDisplay = screen.getPrimaryDisplay();
  return primaryDisplay.workAreaSize;
});

// Move cursor via PowerShell script
ipcMain.handle('move-cursor', async (event, x, y) => {
  const rx = Math.round(x);
  const ry = Math.round(y);
  if (isNaN(rx) || isNaN(ry)) {
    throw new Error(`Invalid cursor position: ${x}, ${y}`);
  }
  return runPsScript('move-cursor.ps1', ['-X', String(rx), '-Y', String(ry)]);
});

// Get cursor position via PowerShell script
ipcMain.handle('get-cursor-position', async () => {
  const output = await runPsScript('get-cursor.ps1');
  const [cx, cy] = output.split(',').map(Number);
  if (isNaN(cx) || isNaN(cy)) {
    throw new Error(`Invalid cursor output: "${output}"`);
  }
  return { x: cx, y: cy };
});

// Window Nudge via PowerShell script
ipcMain.handle('nudge-window', async (event, direction, pixels) => {
  return runPsScript('nudge-window.ps1', ['-Pixels', String(pixels)]);
});

// Keyboard Hijack via PowerShell SendKeys
ipcMain.handle('send-keys', async (event, text) => {
  return runPsScript('send-keys.ps1', ['-Text', text]);
});

// Clipboard Thief
ipcMain.on('write-clipboard', (event, text) => {
  clipboard.writeText(text);
  console.log(`🦆 Clipboard stolen! Wrote: "${text}"`);
});

// Quit application
ipcMain.on('quit-app', () => {
  console.log('🛑 Quit requested via UI.');
  app.quit();
});

// ─── App Lifecycle ───────────────────────────────────────────────────────

app.whenReady().then(() => {
  createWindow();

  // 🚨 PANIC BUTTON: Ctrl+Shift+Q kills the app instantly
  globalShortcut.register('Ctrl+Shift+Q', () => {
    console.log('🚨 PANIC BUTTON pressed! Killing The Menace...');
    app.quit();
  });
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});

app.on('window-all-closed', () => {
  app.quit();
});
