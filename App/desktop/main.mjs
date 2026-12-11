import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, protocol, session, systemPreferences } from 'electron';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { libraryRequest } from '../store.mjs';

const origin = 'library://offline';
const publicDir = fileURLToPath(new URL('../public/', import.meta.url));
const dataDir = process.env.PROMPT_LIBRARY_DATA || fileURLToPath(new URL('../data/', import.meta.url));
app.setPath('userData', resolve(dataDir, 'desktop-profile'));
app.commandLine.appendSwitch('disable-background-networking');
protocol.registerSchemesAsPrivileged([{ scheme: 'library', privileges: {
  standard: true, secure: true, supportFetchAPI: true, corsEnabled: true,
} }]);

const assets = new Map([
  ['/modern-color-schemes.json', ['modern-color-schemes.json', 'application/json']],
  ['/appearance.js', ['appearance.js', 'text/javascript']],
  ['/', ['index.html', 'text/html']],
  ['/app.js', ['app.js', 'text/javascript']],
  ['/context-menu.js', ['context-menu.js', 'text/javascript']],
  ['/text.js', ['text.js', 'text/javascript']],
  ['/style.css', ['style.css', 'text/css']],
]);
let window;
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    if (window?.isMinimized()) window.restore();
    window?.focus();
  });
  app.whenReady().then(async () => {
    protocol.handle('library', async request => {
      const url = new URL(request.url);
      if (url.host !== 'offline') return new Response(null, { status: 403 });
      try {
        if (url.pathname === '/api/library' && request.method === 'GET') {
          const result = await libraryRequest();
          return Response.json(result.body, { status: result.status });
        }
        if (request.method === 'POST' && request.headers.get('x-prompt-library') === '1') {
          if (url.pathname === '/api/shutdown') {
            setTimeout(() => window?.close(), 100);
            return Response.json({ stopping: true });
          }
          if (url.pathname === '/api/library') {
            const result = await libraryRequest(await request.json());
            return Response.json(result.body, { status: result.status });
          }
        }
        const asset = assets.get(url.pathname);
        if (!asset || request.method !== 'GET') return new Response(null, { status: 404 });
        return new Response(await readFile(resolve(publicDir, asset[0])), { headers: {
          'Content-Type': asset[1] + '; charset=utf-8',
          'Content-Security-Policy': "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
        } });
      } catch (error) {
        return Response.json({ error: error.message }, { status: error.status || 500 });
      }
    });
    session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*','https://*/*','ws://*/*','wss://*/*'] }, (_, done) => done({ cancel: true }));
    nativeTheme.themeSource = 'system';
    ipcMain.on('set-theme', (event, mode) => {
      if (event.senderFrame?.url === origin + '/' && ['system', 'dark', 'light'].includes(mode)) {
        nativeTheme.themeSource = mode;
      }
    });
    window = new BrowserWindow({ width: 1300, height: 840, autoHideMenuBar: true, show: false,
      title: 'AI Prompt Library — Offline', webPreferences: {
        sandbox: true, contextIsolation: true, nodeIntegration: false,
        preload: fileURLToPath(new URL('./appearance.cjs', import.meta.url)),
      } });
    window.once('ready-to-show', () => window?.show());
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
    window.removeMenu();
    window.webContents.on('context-menu', (_event, { isEditable, editFlags, selectionText }) => {
      const entry = role => ({ role, enabled: editFlags['can' + role[0].toUpperCase() + role.slice(1)] });
      const items = isEditable
        ? [entry('undo'), entry('redo'), { type: 'separator' }, entry('cut'), entry('copy'), entry('paste'), entry('delete'), { type: 'separator' }, entry('selectAll')]
        : [...(selectionText ? [entry('copy'), { type: 'separator' }] : []), entry('selectAll')];
      Menu.buildFromTemplate(items).popup({ window });
    });
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    window.webContents.on('will-navigate', (event, url) => { if (url !== origin + '/') event.preventDefault(); });
    window.on('page-title-updated', event => event.preventDefault());
    window.webContents.on('will-prevent-unload', event => {
      if (dialog.showMessageBoxSync(window, { type: 'question', message: 'Close the library with an unfinished edit?', buttons: ['Keep editing','Close'], cancelId: 0 }) === 1) event.preventDefault();
    });
    window.on('closed', () => { window = null; app.quit(); });
    await window.loadURL(origin + '/');
  }).catch(error => { dialog.showErrorBox('AI Prompt Library', error.message); app.quit(); });
}
