const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('menaceAPI', {
  // Click-through toggle
  setIgnoreMouseEvents: (ignore, options) => {
    ipcRenderer.send('set-ignore-mouse-events', ignore, options);
  },

  // Screen info
  getScreenSize: () => ipcRenderer.invoke('get-screen-size'),

  // Menace behaviors - OS level
  moveCursor: (x, y) => ipcRenderer.invoke('move-cursor', x, y),
  getCursorPosition: () => ipcRenderer.invoke('get-cursor-position'),
  nudgeWindow: (direction, pixels) => ipcRenderer.invoke('nudge-window', direction, pixels),
  sendKeys: (text) => ipcRenderer.invoke('send-keys', text),
  writeClipboard: (text) => ipcRenderer.send('write-clipboard', text),

  // App control
  quitApp: () => ipcRenderer.send('quit-app'),
});
