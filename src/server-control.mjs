// Only the private desktop protocol can start a listener. Never accept an
// address, port, executable or library path from the renderer.
import { once } from 'node:events';
import { Agent, request } from 'node:http';
import { instance, listen, stopServer } from './http-server.mjs';

const configured = process.env.PROMPT_LIBRARY_PORT || '8765';
let port = Number(configured);
let owned;
let pending;
let closing = false;

// Probe metadata only. Bound both time and size and never follow redirects.
function contact(agent = false, stop = false) {
  return new Promise((resolve, reject) => {
    const req = request({
      host: '127.0.0.1', port, agent, signal: AbortSignal.timeout(1500),
      path: stop ? '/api/shutdown' : '/api/status', method: stop ? 'POST' : 'GET',
      headers: stop ? { 'X-Prompt-Library': '1', 'Content-Type': 'application/json' } : {},
    }, async response => {
      try {
        if (response.statusCode !== 200) throw new Error();
        let data = '';
        for await (const chunk of response) {
          if (data.length + chunk.length > 1024) throw new Error();
          data += chunk;
        }
        const value = JSON.parse(data);
        if (stop ? value.stopping !== true : value.instance !== instance) throw new Error();
        resolve(true);
      } catch (error) {
        response.destroy();
        reject(error);
      }
    });
    req.on('error', error => {
      if (!stop && error.code === 'ECONNREFUSED') resolve(false);
      else reject(error);
    });
    req.end(stop ? JSON.stringify({ instance }) : undefined);
  });
}

async function stopStandalone() {
  const connection = new Agent({ keepAlive: true, maxSockets: 1 });
  try {
    if (!await contact(connection)) return;
    // Only send shutdown over the socket that returned the matching instance.
    // Another application could take the port between two connections.
    connection.createConnection = (_, done) => done(new Error('Server connection changed'));
    await contact(connection, true);
    if (await contact()) throw new Error('Server still running');
  } finally {
    connection.destroy();
  }
}

async function stopOwned() {
  if (!owned) return;
  const closed = once(owned, 'close');
  stopServer(owned);
  await closed;
}

async function control(action) {
  if (!/^\d{1,5}$/.test(configured) || port > 65535) {
    return { error: 'Set PROMPT_LIBRARY_PORT to a number from 1 to 65535 or 0 for a free port.' };
  }
  try {
    // Wait for any browser-initiated shutdown to drain before restarting.
    if (owned && !owned.listening) await once(owned, 'close');
    if (action === 'stop') {
      if (owned) await stopOwned();
      else if (port) await stopStandalone();
      return { running: false, port };
    }
    if (owned?.listening || (port && await contact())) return { running: true, port };
    if (action === 'start' && !closing) {
      owned = await listen(port);
      port = owned.address().port;
      owned.once('close', () => { owned = undefined; });
    }
    return { running: Boolean(owned?.listening), port };
  } catch {
    return { error: action === 'stop'
      ? 'Could not confirm the server stopped. Check the server and try again.'
      : 'Cannot use port ' + port + '. Check for another app or library and try again.' };
  }
}

export async function serverControl(action) {
  if (closing || pending) return { error: 'Server control is busy. Try again.' };
  pending = control(action);
  try { return await pending; }
  finally { pending = undefined; }
}

export async function closeServer() {
  closing = true;
  await pending;
  await stopOwned();
}
