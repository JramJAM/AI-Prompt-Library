// SPDX-FileCopyrightText: 2026 JramJAM
// SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, protocol, screen, session, systemPreferences } from 'electron';
import { access, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { libraryRequest, closeLibrary, dataDirectory } from '../store.mjs';
import { serverControl } from '../server-control.mjs';
import { assets, checkAssets } from '../assets.mjs';
import { fitWindow, readWindowState, writeWindowState } from './window-state.mjs';

const origin = 'library://offline';
const publicDir = fileURLToPath(new URL('../public/', import.meta.url));
const profile = resolve(dataDirectory, 'desktop-profile');
const statePath = resolve(profile, 'window-state.json');
const title = 'JAM Prompt Library';
const icon = fileURLToPath(new URL('./icon.ico', import.meta.url));
app.setPath('userData', profile);
// Keep existing Windows taskbar pins grouped with the renamed application.
app.setAppUserModelId('JramJAM.JAM-AI-Prompt-Library');
app.commandLine.appendSwitch('disable-background-networking');
protocol.registerSchemesAsPrivileged([{ scheme: 'library', privileges: {
  standard: true, secure: true, supportFetchAPI: true, corsEnabled: true,
} }]);

function installEditMenu(window) {
  window.removeMenu();
  window.webContents.on('context-menu', (_event, { isEditable, editFlags, selectionText }) => {
    const entry = role => ({ role, enabled: editFlags['can' + role[0].toUpperCase() + role.slice(1)] });
    const items = isEditable
      ? [entry('undo'), entry('redo'), { type: 'separator' }, entry('cut'), entry('copy'), entry('paste'), entry('delete'), { type: 'separator' }, entry('selectAll')]
      : [...(selectionText ? [entry('copy'), { type: 'separator' }] : []), entry('selectAll')];
    Menu.buildFromTemplate(items).popup({ window });
  });
}

function allowSidebar(main) {
  let sidebar;
  main.webContents.setWindowOpenHandler(({ url, frameName }) => {
    if (sidebar || main.webContents.getURL() !== origin + '/' ||
        url !== 'about:blank' || frameName !== 'jam-library-sidebar') return { action: 'deny' };

    const bounds = main.getBounds();
    const area = screen.getDisplayMatching(bounds).workArea;
    const left = bounds.x - area.x;
    const right = area.x + area.width - bounds.x - bounds.width;
    // Keep the title bar on the same display even when the editor is maximized.
    const position = fitWindow({ ...bounds, maximized: false }, screen);
    position.width = Math.min(440, area.width);
    const x = left > right ? bounds.x - position.width : bounds.x + bounds.width;
    position.x = Math.max(area.x, Math.min(x, area.x + area.width - position.width));
    return { action: 'allow', overrideBrowserWindowOptions: {
      ...position, icon, title: title + ' — Sidebar', minWidth: 360, minHeight: 340,
      frame: true, movable: true, resizable: true, autoHideMenuBar: true,
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: false },
    } };
  });
  main.webContents.on('did-create-window', child => {
    sidebar = child;
    child.once('closed', () => { sidebar = null; });
    child.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    child.webContents.on('will-frame-navigate', event => event.preventDefault());
    installEditMenu(child);
  });
}

let window;
// The secondary process owns no window or pending work. Exit before Chromium
// initializes another cache in the primary instance's profile.
if (!app.requestSingleInstanceLock()) app.exit(0);
else {
  app.on('second-instance', () => {
    if (window?.isMinimized()) window.restore();
    window?.focus();
  });
  app.whenReady().then(async () => {
    const preload = fileURLToPath(new URL('./appearance.cjs', import.meta.url));
    await Promise.all([access(preload), checkAssets()]);
    protocol.handle('library', async request => {
      const url = new URL(request.url);
      if (url.host !== 'offline') return new Response(null, { status: 403 });
      try {
        if (url.pathname === '/api/server' && request.method === 'GET') {
          return Response.json(await serverControl('status'));
        }
        if (url.pathname === '/api/library' && request.method === 'GET') {
          const result = await libraryRequest(undefined, url.searchParams.get('revision'));
          return Response.json(result.body, { status: result.status });
        }
        if (request.method === 'POST' && request.headers.get('x-prompt-library') === '1') {
          if (url.pathname === '/api/server/start' || url.pathname === '/api/server/stop') {
            return Response.json(await serverControl(url.pathname.split('/').pop()));
          }
          if (url.pathname === '/api/library') {
            const data = await request.arrayBuffer();
            if (data.byteLength > 64 * 1024 * 1024 + 1024) return Response.json({ error: 'This request exceeds 64 MB.' }, { status: 413 });
            const result = await libraryRequest(JSON.parse(new TextDecoder().decode(data)));
            return Response.json(result.body, { status: result.status });
          }
        }
        const asset = assets.get(url.pathname);
        if (!asset || request.method !== 'GET') return new Response(null, { status: 404 });
        return new Response(await readFile(resolve(publicDir, asset[0])), { headers: {
          'Content-Type': asset[1],
          'Cache-Control': 'no-store',
          'Content-Security-Policy': "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
        } });
      } catch (error) {
        if (error instanceof SyntaxError) return Response.json({ error: 'Invalid JSON.' }, { status: 400 });
        return Response.json({ error: 'Could not open the library. Check the application files and folder permissions.' }, { status: 500 });
      }
    });
    session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*','https://*/*','ws://*/*','wss://*/*'] }, (_, done) => done({ cancel: true }));
    session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    session.defaultSession.setPermissionCheckHandler(() => false);
    nativeTheme.themeSource = 'system';
    ipcMain.handle('system-dark', event => {
      if (event.senderFrame?.url !== origin + '/') throw new Error('Unexpected frame');
      const source = nativeTheme.themeSource;
      try {
        nativeTheme.themeSource = 'system';
        return nativeTheme.shouldUseDarkColors;
      } finally {
        nativeTheme.themeSource = source;
      }
    });
    ipcMain.on('set-theme', (event, mode) => {
      if (event.senderFrame?.url === origin + '/' && ['system', 'dark', 'light'].includes(mode)) {
        nativeTheme.themeSource = mode;
      }
    });
    let canSaveState = true;
    const state = await readWindowState(statePath).catch(() => {
      canSaveState = false;
      dialog.showErrorBox(title, 'Could not read the saved window position. Check the desktop profile permissions. The original file will be kept.');
    });
    window = new BrowserWindow({ ...fitWindow(state, screen), autoHideMenuBar: true, show: false,
      icon,
      title: title + ' — Offline', webPreferences: {
        sandbox: true, contextIsolation: true, nodeIntegration: false, preload,
      } });
    window.once('ready-to-show', () => {
      if (state?.maximized) window?.maximize();
      window?.show();
    });
    function adjustBounds() {
      if (window && !window.isMaximized() && !window.isMinimized()) {
        window.setBounds(fitWindow({ ...window.getNormalBounds(), maximized: false }, screen));
      }
    }
    screen.on('display-removed', adjustBounds);
    screen.on('display-metrics-changed', adjustBounds);
    function syncAppearance(accent = systemPreferences.getAccentColor()) {
      if (!window || window.webContents.isDestroyed()) return;
      window.webContents.send('windows-appearance', {
        accent, opaque: nativeTheme.prefersReducedTransparency || nativeTheme.inForcedColorsMode,
      });
    }
    window.webContents.on('dom-ready', () => syncAppearance());
    systemPreferences.on('accent-color-changed', (_event, accent) => syncAppearance(accent));
    systemPreferences.on('color-changed', () => syncAppearance());
    nativeTheme.on('updated', () => syncAppearance());
    installEditMenu(window);
    allowSidebar(window);
    window.webContents.on('will-navigate', (event, url) => { if (url !== origin + '/') event.preventDefault(); });
    window.on('page-title-updated', event => event.preventDefault());
    window.webContents.on('will-prevent-unload', event => {
      if (dialog.showMessageBoxSync(window, { type: 'question', message: 'Close the library with an unfinished edit?', buttons: ['Keep editing','Close'], cancelId: 0 }) === 1) event.preventDefault();
    });
    let bounds;
    window.on('close', () => { bounds = { ...window.getNormalBounds(), maximized: window.isMaximized() }; });
    app.on('window-all-closed', () => { /* Wait for pending writes below. */ });
    window.on('closed', async () => {
      window = null;
      const writes = [closeLibrary()];
      if (bounds && canSaveState) writes.push(writeWindowState(statePath, bounds));
      const results = await Promise.allSettled(writes);
      if (results.some(r => r.status === 'rejected')) {
        dialog.showErrorBox(title, 'Could not finish saving. Check the data folder permissions and available disk space before reopening.');
      }
      app.quit();
    });
    await window.loadURL(origin + '/');
  }).catch(() => { dialog.showErrorBox(title, 'Could not start the desktop app. Check the app folder and write access to the data folder, then run desktop setup again.'); app.quit(); });
}
