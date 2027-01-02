// SPDX-FileCopyrightText: 2026 JramJAM
// SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
import { createServer } from 'node:net';
import {
  accessSync, closeSync, constants, fchmodSync, linkSync, fstatSync, fsyncSync, lstatSync, mkdirSync, openSync, readFileSync, readdirSync,
  realpathSync, renameSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { isDeepStrictEqual } from 'node:util';
import { parentPort, workerData } from 'node:worker_threads';
import { applyAction, newLibrary, readLibrary, purgeExpired } from './library.mjs';
import { jamFile as defaults } from './assets.mjs';
import './public/palette.js';

const { directory, isolated } = workerData;
const database = resolve(directory, 'library.json');
const personal = resolve(directory, 'User Themes.json');
const { maxBytes: themeLimit, parse, stringify, combine, remove, fold } = globalThis.JamPalette;
const backups = resolve(directory, 'backups');
const reply = (status, body) => ({ status, body });
let storyUndo;
let cache;

function storageError(message, status = 503) {
  return Object.assign(new Error(message), { status });
}

// Keep one lock across read, validation and rename in both applications.
// Linux abstract sockets disappear even after a crash, independent of cwd.
// Preserve the Windows pipe name for compatibility with earlier versions.
async function acquire(resource = database) {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const path = resource === database ? resolve(realpathSync(directory), 'library.json') : resource;
  const linux = process.platform === 'linux';
  const key = createHash('sha256').update(linux ? path : path.toLowerCase()).digest('hex');
  const mutex = (linux ? '\0' : '\\\\.\\pipe\\') + 'ai-prompt-library-' + key;
  for (let attempt = 0; attempt < 200; attempt++) {
    const lock = createServer(socket => socket.destroy());
    try {
      await new Promise((ready, fail) => {
        lock.once('error', fail);
        lock.listen(mutex, ready);
      });
      return lock;
    } catch (error) {
      if (!['EADDRINUSE', 'EACCES'].includes(error.code)) throw error;
      await delay(25);
    }
  }
  throw storageError('Library storage is busy. Please try again shortly.');
}

function identity(file) {
  return [file.dev, file.ino, file.ctimeNs, file.mtimeNs, file.size].join('/');
}

function fileIdentity(path = database) {
  const file = lstatSync(path, { bigint: true, throwIfNoEntry: false });
  if (!file) return null;
  if (!file.isFile()) throw storageError('The library file is unavailable. Check the data folder and its permissions.');
  return identity(file);
}

function writeAtomic(destination, bytes, verify) {
  const temporary = destination + '.next-' + randomUUID();
  const fd = openSync(temporary, 'wx', 0o600);
  try {
    try {
      writeFileSync(fd, bytes);
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    verify(temporary);
    renameSync(temporary, destination);
  } catch (error) {
    unlinkSync(temporary);
    throw error;
  }
  if (process.platform === 'linux') {
    const folder = openSync(dirname(destination), 'r');
    try { fsyncSync(folder); }
    catch (error) {
      // Some removable and mounted filesystems cannot sync a directory.
      if (!['EINVAL', 'ENOTSUP'].includes(error.code)) {
        throw storageError('The save could not be confirmed. Reopen and check the library before trying again.');
      }
    }
    finally { closeSync(folder); }
  }
}

const themeRevision = bytes => createHash('sha256').update(bytes).digest('hex');
const themeConflict = () => storageError('Color themes changed in another window. Reopen the picker and try again.', 409);

// Return only validated JSON and opaque revisions to the UI. Keep errors local
// to the damaged source and never expose its bytes or a filesystem path.
function readThemes(path) {
  const source = { path, expected: null, document: { themes: [] },
    result: { text: null, revision: null, error: null } };
  try {
    const folder = lstatSync(dirname(path), { throwIfNoEntry: false });
    if (folder && !folder.isDirectory()) throw storageError('Invalid theme folder.');
    source.expected = fileIdentity(path);
    if (!source.expected) return source;
    const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const file = fstatSync(fd, { bigint: true });
      if (identity(file) !== source.expected || file.nlink !== 1n) throw themeConflict();
      if (file.size > themeLimit) throw storageError('Theme file too large.', 413);
      const bytes = readFileSync(fd);
      if (bytes.length !== Number(file.size) || fileIdentity(path) !== source.expected) throw themeConflict();
      const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      source.document = parse(text);
      source.mode = Number(file.mode) & 0o777;
      source.original = bytes;
      source.result = { text, revision: themeRevision(bytes), error: null };
    } finally {
      closeSync(fd);
    }
  } catch {
    source.document = { themes: [] };
    source.result = { text: null, revision: 'invalid', error: 'unreadable' };
  }
  return source;
}

function stageTheme(source, bytes) {
  const temporary = source.path + '.next-' + randomUUID();
  const fd = openSync(temporary, 'wx', 0o600);
  try {
    try {
      writeFileSync(fd, bytes);
      if (source.original && process.platform === 'linux') fchmodSync(fd, source.mode);
      fsyncSync(fd);
    } finally { closeSync(fd); }
    return temporary;
  } catch (error) {
    unlinkSync(temporary);
    throw error;
  }
}

// Preflight and stage both owners before a mixed deletion. Roll back the first
// rename if the other fails, but never replace an intervening external edit.
function commitThemes(sources, changes) {
  const staged = new Map();
  const written = [];
  try {
    for (const [source, document] of changes) {
      if (source.result.error) throw storageError('Repair the damaged theme file before editing.', 422);
      if (source.original) {
        if (!(source.mode & 0o222)) throw storageError('The theme file is read-only.');
        accessSync(source.path, constants.W_OK);
      }
      let text;
      try { text = stringify(document); }
      catch { throw storageError('The theme collection exceeds 16 MiB.', 413); }
      staged.set(source, { path: stageTheme(source, text), revision: themeRevision(text) });
    }
    for (const source of sources) {
      if (readThemes(source.path).result.revision !== source.result.revision) throw themeConflict();
    }
    for (const [source, stage] of staged) {
      if (fileIdentity(source.path) !== source.expected) throw themeConflict();
      if (source.original) {
        renameSync(stage.path, source.path);
        stage.path = null;
      } else {
        // A first import must fail rather than displace a concurrent creation.
        linkSync(stage.path, source.path);
      }
      written.push(source);
    }
  } catch (error) {
    for (const source of written) {
      if (source.original && readThemes(source.path).result.revision === staged.get(source).revision) {
        writeAtomic(source.path, source.original, () => {
          if (readThemes(source.path).result.revision !== staged.get(source).revision) throw themeConflict();
        });
      }
    }
    if (error.code === 'EEXIST') throw themeConflict();
    throw error;
  } finally {
    for (const { path } of staged.values()) if (path) unlinkSync(path);
  }
}

function processThemes(command) {
  const jam = readThemes(defaults);
  const user = readThemes(personal);
  const result = { defaults: jam.result, personal: user.result };
  if (command === undefined) return reply(200, result);
  if (!command?.revisions || !['add', 'remove'].includes(command.action)) {
    throw storageError('Provide a theme action and both revisions.', 400);
  }
  if (command.revisions.defaults !== jam.result.revision ||
      command.revisions.personal !== user.result.revision) throw themeConflict();
  const changes = new Map();
  if (command.action === 'add') {
    if (user.result.error) throw storageError('Repair User Themes.json before adding themes.', 422);
    if (typeof command.text !== 'string') throw storageError('Provide a theme collection.', 400);
    if (Buffer.byteLength(command.text) > themeLimit) throw storageError('Themes exceed 16 MiB.', 413);
    let incoming;
    try { incoming = parse(command.text); }
    catch { throw storageError('The theme collection is invalid.', 400); }
    const existing = new Set(user.document.themes.map(t => fold(t.id)));
    const installed = new Map(jam.document.themes.map(t => [fold(t.id), t]));
    const additions = incoming.themes.filter(t => !existing.has(fold(t.id)) &&
      !isDeepStrictEqual(t, installed.get(fold(t.id))));
    if (!additions.length) return reply(200, result);
    user.document.themes.push(...additions);
    changes.set(user, user.document);
  } else {
    if (!Array.isArray(command.ids) || !command.ids.length || command.ids.some(id => typeof id !== 'string')) {
      throw storageError('Choose themes to remove.', 400);
    }
    const requested = new Set(command.ids);
    const visible = combine(jam.document, user.document);
    const chosen = new Set(visible.themes.filter(t => requested.has(t.id)));
    if (chosen.size !== requested.size) throw themeConflict();
    for (const source of [jam, user]) {
      const ids = source.document.themes.filter(t => chosen.has(t)).map(t => t.id);
      if (ids.length) changes.set(source, remove(source.document, ids));
    }
  }
  commitThemes([jam, user], changes);
  return reply(200, { defaults: readThemes(defaults).result, personal: readThemes(personal).result });
}

function snapshot(reason, source = database) {
  mkdirSync(backups, { recursive: true, mode: 0o700 });
  if (!lstatSync(backups).isDirectory()) throw storageError('The backups folder is unavailable. Check the data folder permissions.');
  const stamp = new Date().toISOString().replaceAll(':', '-');
  const path = resolve(backups, `before-${reason}-${stamp}-${randomUUID()}.json`);
  const original = readFileSync(source);
  writeAtomic(path, original, temporary => {
    if (!original.equals(readFileSync(temporary))) throw storageError('Backup verification failed. The library was left unchanged.');
  });
}

function persist(library, importBackup = false) {
  const next = readLibrary(library);
  const expected = cache?.identity ?? null;
  // Linux allows renaming over a read-only file in a writable folder.
  if (expected && process.platform === 'linux') accessSync(database, constants.W_OK);
  if (importBackup || cache?.needsBackup) snapshot(importBackup ? 'import' : 'upgrade');
  writeAtomic(database, JSON.stringify(next), () => {
    if (fileIdentity() !== expected) throw storageError('The library file changed. Reload and check your work before saving again.');
  });
  cache = { identity: fileIdentity(), library: next };
  return next;
}

function load() {
  const identity = fileIdentity();
  if (identity && identity === cache?.identity) return cache.library;
  storyUndo = undefined;
  if (!identity) {
    if (cache || readdirSync(directory).some(name => /^library\.json($|\.next)/i.test(name)) ||
        (lstatSync(backups, { throwIfNoEntry: false }) && readdirSync(backups).some(name => /^before-(import|upgrade)-/.test(name)))) {
      throw storageError('The library file is missing. Keep the data folder safe and follow the recovery steps in the user guide.', 422);
    }
    return persist(newLibrary());
  }
  const bytes = readFileSync(database);
  try {
    const original = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    const library = readLibrary(original);
    // Older schema-1 files can lack these two defaults. Preserve an exact copy
    // before any other normalization, including unrecognized legacy metadata.
    const needsBackup = !isDeepStrictEqual({ stories: [], revision: 0, ...original }, library);
    cache = { identity, library, needsBackup };
    return library;
  } catch {
    throw storageError('Cannot read library.json. Keep the original file safe and follow the recovery steps in the user guide.', 422);
  }
}

function processRequest(command, revision, source, now = Date.now()) {
  let library = source?.library ?? load();
  const expose = value => source ? { ...value, shared: { id: source.id, stamp: source.stamp } } : value;
  const save = (next, backup) => source ? persistShared(source, next, backup) : persist(next, backup);
  const clean = { ...library };
  if (purgeExpired(clean, now)) {
    clean.revision++;
    library = save(clean);
  }
  if (command === undefined) {
    const unchanged = revision === (source?.stamp ?? String(library.revision)) || revision === 'maintenance';
    return reply(200, unchanged ? { unchanged: true } : expose(library));
  }
  if (command?.revision !== library.revision || command?.shared?.id !== source?.id ||
      command?.shared?.stamp !== source?.stamp) {
    return reply(409, { error: 'The library changed in another window.', library: expose(library) });
  }
  const next = structuredClone(library);
  let id;
  if (command.action === 'undoStory') {
    if (!storyUndo || storyUndo.revision !== library.revision || storyUndo.stamp !== source?.stamp || command.values?.token !== storyUndo.token) {
      return reply(409, { error: 'This change can no longer be undone.', library: expose(library) });
    }
    next.stories = storyUndo.stories;
    id = storyUndo.id;
  } else if (source && command.action === 'copyStory') {
    id = randomUUID();
    next.stories.push({ ...command.values?.story, id });
  } else {
    id = applyAction(next, command, randomUUID);
  }
  next.revision++;
  const saved = save(next, command.action === 'import');
  const storyAction = ['createStory','copyStory','renameStory','deleteStory','addStep','editStep','deleteStep','moveStep'].includes(command.action);
  storyUndo = storyAction ? { stamp: source?.stamp, revision: saved.revision, token: randomUUID(), stories: library.stories, id } : null;
  return reply(200, { library: expose(saved), id, undoToken: storyUndo?.token });
}

// The connection belongs to this installation. Never include the path in a
// response, backup, portable Windows upgrade or the shared document itself.
const connection = process.platform === 'win32' && !isolated && process.env.LOCALAPPDATA
  ? resolve(process.env.LOCALAPPDATA, 'JAM AI Prompt Library', 'Connections', themeRevision(directory.toLowerCase()) + '.json')
  : resolve(directory, 'shared-connection.json');

function readConnection() {
  if (!fileIdentity(connection)) return null;
  try {
    const value = JSON.parse(readFileSync(connection, 'utf8'));
    if (typeof value.id === 'string' && value.id && isAbsolute(value.path) && /\.json$/i.test(value.path)) return value;
  } catch { /* Keep malformed settings intact. */ }
  throw storageError('Cannot read the shared library setting. Repair the local connection file before continuing.');
}

function sharedPath(path) {
  if (typeof path !== 'string' || !isAbsolute(path) || !/\.json$/i.test(path) ||
      (process.platform === 'win32' && (!/^(?:[a-z]:[\\/]|[\\/]{2}[^?.\\/])/i.test(path) || path.slice(2).includes(':')))) {
    throw storageError('Enter the full path to a .json file in an existing folder.', 400);
  }
  const parent = realpathSync(dirname(path));
  const inside = relative(realpathSync(directory), parent);
  if (!inside || (!isAbsolute(inside) && inside !== '..' && !inside.startsWith('..' + sep))) {
    throw storageError('Choose a file outside the app’s private data folder.', 400);
  }
  return resolve(path);
}

let lastShared;
const sharedStamp = (id, bytes) => themeRevision(id + themeRevision(bytes));

function readShared({ path, id }) {
  const expected = fileIdentity(path);
  if (!expected) throw storageError('Shared library missing. Reconnect the folder or restore the file, then retry.');
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  let bytes, file;
  try {
    file = fstatSync(fd, { bigint: true });
    if (identity(file) !== expected || file.nlink !== 1n) throw storageError('Choose a regular shared library file without links.');
    bytes = readFileSync(fd);
  } finally { closeSync(fd); }
  if (fileIdentity(path) !== expected) throw storageError('The shared file changed while opening. Retry.');
  const stamp = sharedStamp(id, bytes);
  const source = { path, id, stamp, mode: Number(file.mode) & 0o777 };
  // Hash the actual bytes even if the network reports unchanged metadata.
  // The validated snapshot stays immutable. Commands edit a structured clone.
  if (stamp === lastShared?.stamp) return { ...source, library: lastShared.library };
  try {
    const raw = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    const library = readLibrary(raw);
    if (!isDeepStrictEqual({ stories: [], revision: 0, ...raw }, library)) throw new Error();
    lastShared = { stamp, library };
    return { ...source, library };
  } catch {
    throw storageError('Invalid or unsupported shared library. The file was left untouched. Repair or restore it and retry.', 422);
  }
}

// Exclusive creation works across cooperating hosts on a coherent share.
// Never steal a lock by age. A disconnected writer may still be alive.
async function withWriter(path, run) {
  const lock = path + '.lock';
  const token = randomUUID();
  for (let attempt = 0; attempt < 80; attempt++) {
    try { writeFileSync(lock, token, { flag: 'wx', mode: 0o600 }); }
    catch (error) {
      if (error.code !== 'EEXIST') throw error;
      await delay(50);
      continue;
    }
    const owned = () => readFileSync(lock, 'utf8') === token;
    try { return run(owned); }
    finally { if (owned()) unlinkSync(lock); }
  }
  throw storageError('Shared library busy. Retry shortly. Remove its .lock file only after closing all writers on every device.');
}

function persistShared(source, next, backup) {
  const library = readLibrary(next);
  accessSync(source.path, constants.W_OK);
  if (backup) snapshot('import', source.path);
  const bytes = JSON.stringify(library);
  writeAtomic(source.path, bytes, temporary => {
    if (process.platform === 'linux') {
      const fd = openSync(temporary, 'r');
      try { fchmodSync(fd, source.mode); } finally { closeSync(fd); }
    }
    if (readFileSync(temporary, 'utf8') !== bytes || !source.owned() || readShared(source).stamp !== source.stamp) {
      throw storageError('The shared library changed before saving. Review the latest copy and retry.');
    }
  });
  source.stamp = sharedStamp(source.id, bytes);
  lastShared = { stamp: source.stamp, library };
  return library;
}

async function configure(command, active) {
  const { mode, path } = command.values ?? {};
  if (mode === 'disable') {
    if (!active || command.shared?.id !== active.id) throw storageError('The connection changed. Refresh and retry.', 409);
    if (!fileIdentity()) throw storageError('Restore the missing local library before disconnecting.');
    const library = load();
    unlinkSync(connection);
    lastShared = undefined;
    storyUndo = null;
    return reply(200, { library });
  }
  if (active || command.shared || !['create', 'connect'].includes(mode) || command.revision !== load().revision) {
    throw storageError('The library changed. Refresh before choosing a shared file.', 409);
  }
  const config = { path: sharedPath(path), id: randomUUID() };
  return withWriter(config.path, owned => {
    if (mode === 'create') {
      // Exclusive first creation never replaces an existing file, even if a
      // non-participating writer created it while the dialog was open.
      if (fileIdentity(config.path)) throw storageError('This file already exists. Connect to it or choose a new name.', 409);
      const initial = load();
      if (initial.revision !== command.revision) throw storageError('Refresh before creating the shared file.', 409);
      const fd = openSync(config.path, 'wx', 0o600);
      try {
        writeFileSync(fd, JSON.stringify(initial));
        fsyncSync(fd);
      } finally { closeSync(fd); }
    }
    const source = readShared(config);
    accessSync(source.path, constants.W_OK);
    if (mode === 'create' && !isDeepStrictEqual(source.library, load())) {
      throw storageError('The new file could not be verified. Check it before connecting.');
    }
    mkdirSync(dirname(connection), { recursive: true, mode: 0o700 });
    writeAtomic(connection, JSON.stringify(config), () => {
      if (!owned() || fileIdentity(connection)) throw storageError('The connection changed. Refresh and retry.');
    });
    storyUndo = null;
    return reply(200, { library: { ...source.library, shared: { id: source.id, stamp: source.stamp } } });
  });
}

async function routeLibrary(command, revision) {
  const active = readConnection();
  // Local Trash maintenance must never open a network file while idle.
  // Shared expiry runs on the next foreground read or locked mutation.
  if (active && command === undefined && revision === 'maintenance') return reply(200, { unchanged: true });
  if (!active && command?.action !== 'sharing') return processRequest(command, revision);
  try {
    if (command?.action === 'sharing') return await configure(command, active);
    // Reads see whole files across atomic replacements. Expiry is a mutation
    // and must re-read under the same lock as explicit saves.
    if (command === undefined) {
      const source = readShared(active);
      const now = Date.now();
      if (!purgeExpired({ ...source.library }, now)) return processRequest(command, revision, source, now);
    }
    return await withWriter(active.path, owned =>
      processRequest(command, revision, { ...readShared(active), owned }));
  } catch (error) {
    const safe = [400, 409, 413, 422, 503].includes(error.status);
    return reply(safe ? error.status : 503, {
      error: safe ? error.message : 'Cannot confirm shared file access. Check the network, file and folder permissions, then retry.',
      sharingId: active?.id,
    });
  }
}

parentPort.on('message', async ({ command, revision, themes }) => {
  let result;
  try {
    const lock = await acquire();
    try {
      // Several profiles can share an editable installation. Lock that file
      // after the profile lock so reads cannot observe a partial batch.
      const shared = themes ? await acquire(defaults) : null;
      try { result = themes ? processThemes(command) : await routeLibrary(command, revision); }
      finally { if (shared) await new Promise(done => shared.close(done)); }
    } finally {
      await new Promise(done => lock.close(done));
    }
  } catch (error) {
    // Only application validation messages are safe to send to clients.
    result = [400, 409, 413, 422, 503].includes(error.status)
      ? reply(error.status, { error: error.message })
      : reply(500, { error: 'Cannot access the library. Check free disk space and permissions on the data folder, then try again.' });
  }
  parentPort.postMessage(result);
});
