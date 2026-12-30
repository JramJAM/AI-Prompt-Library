// SPDX-FileCopyrightText: 2026 JramJAM
// SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
import { createServer } from 'node:net';
import {
  accessSync, closeSync, constants, fchmodSync, linkSync, fstatSync, fsyncSync, lstatSync, mkdirSync, openSync, readFileSync, readdirSync,
  realpathSync, renameSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { isDeepStrictEqual } from 'node:util';
import { parentPort, workerData as directory } from 'node:worker_threads';
import { applyAction, newLibrary, readLibrary, purgeExpired } from './library.mjs';
import { jamFile as defaults } from './assets.mjs';
import './public/palette.js';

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

function snapshot(reason) {
  mkdirSync(backups, { recursive: true, mode: 0o700 });
  if (!lstatSync(backups).isDirectory()) throw storageError('The backups folder is unavailable. Check the data folder permissions.');
  const stamp = new Date().toISOString().replaceAll(':', '-');
  const path = resolve(backups, `before-${reason}-${stamp}-${randomUUID()}.json`);
  const original = readFileSync(database);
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

function processRequest(command, revision) {
  let library = load();
  const clean = { ...library };
  if (purgeExpired(clean)) {
    clean.revision++;
    library = persist(clean);
  }
  if (command === undefined) {
    const unchanged = revision === String(library.revision) || revision === 'maintenance';
    return reply(200, unchanged ? { unchanged: true } : library);
  }
  if (command?.revision !== library.revision) {
    return reply(409, { error: 'The library changed in another window.', library });
  }
  const next = structuredClone(library);
  let id;
  if (command.action === 'undoStory') {
    if (!storyUndo || storyUndo.revision !== library.revision || command.values?.token !== storyUndo.token) {
      return reply(409, { error: 'This change can no longer be undone.', library });
    }
    next.stories = storyUndo.stories;
    id = storyUndo.id;
  } else {
    id = applyAction(next, command, randomUUID);
  }
  next.revision++;
  const saved = persist(next, command.action === 'import');
  const storyAction = ['createStory','renameStory','deleteStory','addStep','editStep','deleteStep','moveStep'].includes(command.action);
  storyUndo = storyAction ? { revision: saved.revision, token: randomUUID(), stories: library.stories, id } : null;
  return reply(200, { library: saved, id, undoToken: storyUndo?.token });
}

parentPort.on('message', async ({ command, revision, themes }) => {
  let result;
  try {
    const lock = await acquire();
    try {
      // Several profiles can share an editable installation. Lock that file
      // after the profile lock so reads cannot observe a partial batch.
      const shared = themes ? await acquire(defaults) : null;
      try { result = themes ? processThemes(command) : processRequest(command, revision); }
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
