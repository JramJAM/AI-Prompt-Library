// SPDX-FileCopyrightText: 2026 JramJAM
// SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
// Only the private desktop protocol can start a listener. Never accept an
// address, port, executable or library path from the renderer.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { Agent, request } from 'node:http';
import { lstat, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { instance } from './http-server.mjs';
import { stateDirectory } from './store.mjs';

const configured = process.env.PROMPT_LIBRARY_PORT || '8765';
let port = Number(configured);
let pending;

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

// Port 0 is used for isolated profiles. Remember the chosen port so a new
// desktop process can find the same server. This hint never proves identity.
async function automaticPort(start) {
  const path = join(stateDirectory, 'server-port-' + instance + '.local');
  try {
    const file = await lstat(path);
    if (!file.isFile() || file.size > 5) throw new Error('Invalid port file');
    const value = await readFile(path, 'utf8');
    if (!/^[1-9]\d{0,4}$/.test(value) || Number(value) > 65535) throw new Error('Invalid port');
    return Number(value);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    if (!start) return 0;
  }
  const probe = createServer();
  probe.listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const selected = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  await mkdir(stateDirectory, { recursive: true, mode: 0o700 });
  await writeFile(path, String(selected), { flag: 'wx', mode: 0o600 });
  return selected;
}

async function startStandalone() {
  // Use the same bundled Node runtime as the BAT on Windows, or the GTK
  // bridge's Node executable on Linux. No pipes or handles tie it to the UI.
  const child = spawn(process.execPath, [join(import.meta.dirname, 'server.mjs')], {
    detached: true, windowsHide: true, stdio: 'ignore',
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', PROMPT_LIBRARY_PORT: String(port) },
  });
  await once(child, 'spawn');
  child.unref();
  for (let attempt = 0; attempt < 50; attempt++) {
    await delay(100);
    if (await contact()) return;
    if (child.exitCode !== null || child.signalCode !== null) break;
  }
  throw new Error('Server did not start');
}

async function control(action) {
  if (!/^\d{1,5}$/.test(configured) || port > 65535) {
    return { error: 'Set PROMPT_LIBRARY_PORT to a number from 1 to 65535 or 0 for a free port.' };
  }
  try {
    if (!port) port = await automaticPort(action === 'start');
    if (action === 'stop') {
      if (port) await stopStandalone();
      return { running: false, port };
    }
    if (port && await contact()) return { running: true, port };
    if (action !== 'start') return { running: false, port };
    await startStandalone();
    return { running: true, port };
  } catch {
    return { error: action === 'stop'
      ? 'Could not confirm the server stopped. Check the server and try again.'
      : 'Cannot use port ' + port + '. Check for another app or library and try again.' };
  }
}

export async function serverControl(action) {
  if (pending) return { error: 'Server control is busy. Try again.' };
  pending = control(action);
  try { return await pending; }
  finally { pending = undefined; }
}
