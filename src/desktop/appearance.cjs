// SPDX-FileCopyrightText: 2026 JramJAM
// SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
// Sandboxed preload. CSS handles the color scheme and Windows contrast themes.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktopAppearance', {
  setTheme: mode => ipcRenderer.send('set-theme', mode),
  chooseLibrary: mode => ipcRenderer.invoke('choose-library', mode),
  saveThemes: files => ipcRenderer.invoke('save-themes', files),
});

ipcRenderer.on('windows-appearance', (_event, { accent, opaque }) => {
  const root = document.documentElement;
  if (!root) return;
  if (/^[0-9a-f]{8}$/i.test(accent)) {
    root.style.setProperty('--windows-accent', '#' + accent.slice(0, 6));
  } else {
    root.style.removeProperty('--windows-accent');
  }
  root.toggleAttribute('data-opaque', opaque);
});
