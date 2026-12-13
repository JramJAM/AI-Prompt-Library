import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';

export const dataDirectory = resolve(process.env.PROMPT_LIBRARY_DATA || fileURLToPath(new URL('./data/', import.meta.url)));

let worker;
let closing = false;
let pending = 0;
let queue = Promise.resolve();
const unavailable = { status: 503, body: { error: 'Library storage is unavailable. Reopen the library and check your last save before trying again.' } };

// Serialize work off the desktop UI thread. Only one command is sent at a time.
// Never replay a failed request automatically, since it might already be on disk.
function dispatch(command, revision) {
  if (!worker) {
    const thread = new Worker(new URL('./storage-worker.mjs', import.meta.url), {
      workerData: dataDirectory, execArgv: [],
    });
    worker = thread;
    thread.on('error', () => { if (worker === thread) worker = null; });
    thread.on('exit', () => { if (worker === thread) worker = null; });
  }
  const active = worker;
  return new Promise(resolve => {
    const failed = () => finish(unavailable);
    function finish(result) {
      active.off('exit', failed);
      active.off('message', finish);
      active.unref();
      resolve(result);
    }
    active.once('exit', failed);
    active.once('message', finish);
    active.ref();
    try { active.postMessage({ command, revision }); }
    catch { failed(); }
  });
}

export function libraryRequest(command, revision) {
  if (closing) return Promise.resolve(unavailable);
  if (pending >= 32) return Promise.resolve({ status: 503, body: { error: 'The library is busy. Please try again shortly.' } });
  pending++;
  const result = queue.then(() => dispatch(command, revision)).catch(() => unavailable);
  queue = result.then(() => { pending--; });
  return result;
}

export async function closeLibrary() {
  closing = true;
  await queue;
  await worker?.terminate();
}
