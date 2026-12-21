// SPDX-FileCopyrightText: 2026 JramJAM
// SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
// Private, ordered requests from the GTK window. HTTP is opt-in.
import { readFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { once } from 'node:events';
import { assets, checkAssets } from '../assets.mjs';
import { closeLibrary, libraryRequest } from '../store.mjs';
import { serverControl } from '../server-control.mjs';

const json = (status, value) => [status, 'application/json', Buffer.from(JSON.stringify(value))];

async function serve(line) {
  const split = line.indexOf('\t');
  const [method, target] = JSON.parse(line.slice(0, split));
  const url = new URL(target);
  if (url.protocol !== 'library:' || url.host !== 'offline') return json(403, {});
  if (method === 'GET') {
    if (url.pathname === '/api/server') return json(200, await serverControl('status'));
    const asset = assets.get(url.pathname);
    if (asset) {
      if (url.pathname === '/') await checkAssets();
      return [200, asset[1], await readFile(new URL('../public/' + asset[0], import.meta.url))];
    }
  }
  if (method === 'POST' && ['/api/server/start', '/api/server/stop'].includes(url.pathname)) {
    return json(200, await serverControl(url.pathname.split('/').pop()));
  }
  if (url.pathname !== '/api/library' || !['POST', 'GET'].includes(method)) return json(404, {});
  const result = method === 'GET' ? await libraryRequest(undefined, url.searchParams.get('revision'))
    : await libraryRequest(JSON.parse(line.slice(split + 1)));
  return json(result.status, result.body);
}

const input = createInterface({ input: process.stdin, crlfDelay: Infinity });
try {
  for await (const line of input) {
    const [status, type, data] = await serve(line).catch(error => error instanceof SyntaxError
      ? json(400, { error: 'Invalid request.' })
      : json(500, { error: 'Check the application files and data folder permissions.' }));
    process.stdout.write(JSON.stringify([status, type, data.length]) + '\n');
    if (!process.stdout.write(data)) await once(process.stdout, 'drain');
  }
} finally {
  await closeLibrary();
}
