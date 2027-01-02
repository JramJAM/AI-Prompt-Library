// SPDX-FileCopyrightText: 2026 JramJAM
// SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, protocol, screen, session, systemPreferences } from 'electron';
import { access, lstat, open, readFile, unlink } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, isAbsolute, resolve } from 'node:path';
import '../public/palette.js';
import { closeLibrary, dataDirectory, storageRoutes } from '../store.mjs';
import { serverControl } from '../server-control.mjs';
import { assets, assetURL, checkAssets } from '../assets.mjs';
import { fitWindow, readWindowState, writeWindowState } from './window-state.mjs';

const origin = 'library://offline';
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

let window, themeExport;

function fromLibrary(event) {
  return window && !window.isDestroyed() && event.sender === window.webContents &&
    event.senderFrame === window.webContents.mainFrame && event.senderFrame?.url === origin + '/';
}

async function saveThemes(files) {
  if (!Array.isArray(files) || files.length < 2) throw new Error('Expected multiple themes.');
  const { parse, stringify } = globalThis.JamPalette;
  const names = new Set();
  let bytes = 0;
  const batch = Array.from(files, ({ file, text }) => {
    if (typeof file !== 'string' || file.length > 255 || !file.endsWith('.json') ||
        !file.slice(0, -5).trim() || /[<>:"/\\|?*\x00-\x1f]|\p{Surrogate}/u.test(file) ||
        /^(con|prn|aux|nul|conin\$|conout\$|com[\d¹²³]|lpt[\d¹²³]) *\./i.test(file) ||
        names.has(file.toUpperCase())) throw new Error('Invalid theme filename.');
    names.add(file.toUpperCase());
    const collection = parse(text);
    if (!collection.themes.length) throw new Error('Empty theme export.');
    const contents = stringify(collection);
    bytes += Buffer.byteLength(contents);
    if (bytes > 64 * 1024 * 1024) throw new Error('Theme export too large.');
    return { file, text: contents };
  });
  const { canceled, filePaths } = await dialog.showOpenDialog(window, {
    title: 'Choose a folder for the theme files', properties: ['openDirectory'],
  });
  if (canceled || !window) return false;
  if (filePaths.length !== 1 || !isAbsolute(filePaths[0])) throw new Error('Choose a folder.');
  const folder = resolve(filePaths[0]);
  const created = [];
  try {
    // Reserve all names exclusively before writing any data, including on
    // case-insensitive filesystems or if another app creates a file meanwhile.
    for (const { file, text } of batch) {
      const path = resolve(folder, file);
      if (dirname(path) !== folder) throw new Error('Invalid destination.');
      created.push({ path, text, handle: await open(path, 'wx') });
    }
    for (const { handle, text } of created) {
      await handle.writeFile(text);
      await handle.sync();
    }
    return true;
  } catch (error) {
    // Do not remove an unrelated file substituted after we opened ours.
    await Promise.allSettled(created.map(async ({ path, handle }) => {
      const ours = await handle.stat({ bigint: true });
      const current = await lstat(path, { bigint: true });
      if (ours.dev === current.dev && ours.ino === current.ino) await unlink(path);
    }));
    throw error;
  } finally {
    await Promise.all(created.map(({ handle }) => handle.close()));
  }
}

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
        const storage = storageRoutes.get(url.pathname);
        if (storage && request.method === 'GET') {
          const result = await storage(undefined, url.searchParams.get('revision'));
          return Response.json(result.body, { status: result.status, headers: { 'Cache-Control': 'no-store' } });
        }
        if (request.method === 'POST' && request.headers.get('x-prompt-library') === '1') {
          if (url.pathname === '/api/server/start' || url.pathname === '/api/server/stop') {
            return Response.json(await serverControl(url.pathname.split('/').pop()));
          }
          if (storage) {
            const data = await request.arrayBuffer();
            if (data.byteLength > 64 * 1024 * 1024 + 1024) return Response.json({ error: 'This request exceeds 64 MB.' }, { status: 413 });
            const result = await storage(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(data)));
            return Response.json(result.body, { status: result.status });
          }
        }
        const asset = assets.get(url.pathname);
        if (!asset || request.method !== 'GET') return new Response(null, { status: 404 });
        return new Response(await readFile(assetURL(asset[0])), { headers: {
          'Content-Type': asset[1],
          'Cache-Control': 'no-store',
          'Content-Security-Policy': "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
        } });
      } catch (error) {
        if (error instanceof SyntaxError || error.code === 'ERR_ENCODING_INVALID_ENCODED_DATA') {
          return Response.json({ error: 'Invalid JSON.' }, { status: 400 });
        }
        return Response.json({ error: 'Could not open the library. Check the application files and folder permissions.' }, { status: 500 });
      }
    });
    session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*','https://*/*','ws://*/*','wss://*/*'] }, (_, done) => done({ cancel: true }));
    session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    session.defaultSession.setPermissionCheckHandler(() => false);
    nativeTheme.themeSource = 'system';
    ipcMain.on('set-theme', (event, mode) => {
      if (fromLibrary(event) && ['system', 'dark', 'light'].includes(mode)) {
        nativeTheme.themeSource = mode;
      }
    });
    ipcMain.handle('choose-library', async (event, mode) => {
      if (!fromLibrary(event) || !['create', 'connect'].includes(mode)) throw new Error('Invalid request.');
      const filters = [{ name: 'Shared library', extensions: ['json'] }];
      if (mode === 'create') {
        const result = await dialog.showSaveDialog(window, {
          title: 'Choose a new shared file', defaultPath: 'Library.json', filters,
        });
        return result.canceled ? '' : result.filePath;
      }
      const result = await dialog.showOpenDialog(window, {
        title: 'Connect to a shared library', properties: ['openFile'], filters,
      });
      return result.canceled ? '' : result.filePaths[0];
    });
    ipcMain.handle('save-themes', async (event, files) => {
      if (!fromLibrary(event) || themeExport) throw new Error('Theme export unavailable.');
      try {
        themeExport = saveThemes(files);
        return await themeExport;
      } catch {
        throw new Error('Could not export themes. Choose a writable folder with no conflicting filenames.');
      } finally {
        themeExport = null;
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
      if (themeExport) writes.push(themeExport);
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
