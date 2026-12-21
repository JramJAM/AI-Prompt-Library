// SPDX-FileCopyrightText: 2026 JramJAM
// SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
import { createServer } from 'node:net';
import {
  accessSync, closeSync, constants, fsyncSync, lstatSync, mkdirSync, openSync, readFileSync, readdirSync,
  realpathSync, renameSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { isDeepStrictEqual } from 'node:util';
import { parentPort, workerData as directory } from 'node:worker_threads';
import { applyAction, newLibrary, readLibrary, purgeExpired } from './library.mjs';

const database = resolve(directory, 'library.json');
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
async function acquire() {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const path = resolve(realpathSync(directory), 'library.json');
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

function fileIdentity() {
  const file = lstatSync(database, { bigint: true, throwIfNoEntry: false });
  if (!file) return null;
  if (!file.isFile()) throw storageError('The library file is unavailable. Check the data folder and its permissions.');
  return [file.dev, file.ino, file.ctimeNs, file.mtimeNs, file.size].join('/');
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

parentPort.on('message', async ({ command, revision }) => {
  let result;
  try {
    const lock = await acquire();
    try {
      result = processRequest(command, revision);
    } finally {
      await new Promise(done => lock.close(done));
    }
  } catch (error) {
    // Only application validation messages are safe to send to clients.
    result = [400, 422, 503].includes(error.status)
      ? reply(error.status, { error: error.message })
      : reply(500, { error: 'Cannot access the library. Check free disk space and permissions on the data folder, then try again.' });
  }
  parentPort.postMessage(result);
});
