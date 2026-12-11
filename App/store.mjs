import { createServer } from 'node:net';
import { mkdirSync, readFileSync, renameSync, writeFileSync, realpathSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { applyAction, newLibrary, readLibrary, purgeExpired } from './library.mjs';

const directory = process.env.PROMPT_LIBRARY_DATA || fileURLToPath(new URL('./data/', import.meta.url));
mkdirSync(directory, { recursive: true });
const database = resolve(realpathSync(directory), 'library.json');
const key = createHash('sha256').update(database.toLowerCase()).digest('hex');
const mutex = '\\\\.\\pipe\\ai-prompt-library-' + key;
let storyUndo;
const reply = (status, body) => ({ status, body });

async function acquire() {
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
  throw new Error('Library storage is busy.');
}
function persist(library) {
  const pending = `${database}.next`;
  writeFileSync(pending, JSON.stringify(library), { encoding: 'utf8', flush: true });
  renameSync(pending, database);
}

function load() {
  try {
    return readLibrary(JSON.parse(readFileSync(database, 'utf8')));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    const library = newLibrary();
    persist(library);
    return library;
  }
}

export async function libraryRequest(command) {
  const lock = await acquire();
  try {
    const library = load();
    if (purgeExpired(library)) {
      library.revision++;
      persist(library);
    }
    if (command === undefined) return reply(200, library);

    if (command?.revision !== library.revision) {
      return reply(409, { error: 'The library changed in another browser.', library });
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
    next.revision += 1;
    persist(next);
    const storyAction = ['createStory','renameStory','deleteStory','addStep','editStep','deleteStep','moveStep'].includes(command.action);
    storyUndo = storyAction ? { revision: next.revision, token: randomUUID(), stories: library.stories, id } : null;

    return reply(200, { library: next, id, undoToken: storyUndo?.token });
  } finally {
    await new Promise(done => lock.close(done));
  }
}