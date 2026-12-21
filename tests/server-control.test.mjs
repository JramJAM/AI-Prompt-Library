// SPDX-FileCopyrightText: 2026 JramJAM
// SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import test from 'node:test';
import { isolate } from './backend-fixture.mjs';

test('desktop leaves other services alone, recovers the port and keeps offline storage usable', async () => {
  const { dir, cleanup } = await isolate('JAM server control ');
  const requests = [];
  let disconnect = false;
  let reply = '{"instance":"another library"}';
  const other = createServer((request, response) => {
    requests.push([request.method, request.url]);
    if (disconnect) response.setHeader('Connection', 'close');
    response.end(reply);
  });
  let controller, store;
  try {
    other.listen(0, '127.0.0.1');
    await once(other, 'listening');
    const port = other.address().port;
    const url = 'http://127.0.0.1:' + port + '/api/';
    process.env.PROMPT_LIBRARY_DATA = dir;
    process.env.PROMPT_LIBRARY_PORT = String(port);
    controller = await import('../src/server-control.mjs');
    store = await import('../src/store.mjs');
    const { serverControl } = controller;
    for (const action of ['status', 'start', 'stop']) {
      assert.ok((await serverControl(action)).error);
    }
    reply = 'not JSON';
    assert.ok((await serverControl('stop')).error);
    const { instance } = await import('../src/http-server.mjs');
    reply = JSON.stringify({ instance });
    disconnect = true;
    assert.ok((await serverControl('stop')).error);
    assert.deepEqual(requests, Array(5).fill(['GET', '/api/status']));
    assert.equal(other.listening, true);
    await new Promise(resolve => other.close(resolve));

    const { listen, stopServer } = await import('../src/http-server.mjs');
    const standalone = await listen(port);
    try {
      assert.deepEqual(await serverControl('status'), { running: true, port });
      assert.deepEqual(await serverControl('stop'), { running: false, port });
      assert.equal(standalone.listening, false);
    } finally { stopServer(standalone); }

    const start = serverControl('start');
    assert.match((await serverControl('start')).error, /busy/);
    assert.deepEqual(await start, { running: true, port });
    assert.deepEqual(await serverControl('start'), { running: true, port });
    const stop = await fetch(url + 'shutdown', {
      method: 'POST', headers: { 'X-Prompt-Library': '1', 'Content-Type': 'application/json' }, body: '{}',
    });
    assert.equal((await stop.json()).stopping, true);
    assert.deepEqual(await serverControl('status'), { running: false, port });
    const saved = await store.libraryRequest({ revision: 0, action: 'createStory', values: { title: 'Example' } });
    assert.equal(saved.status, 200);
    assert.deepEqual(await serverControl('start'), { running: true, port });
    assert.equal((await (await fetch(url + 'library')).json()).stories.length, 1);
    assert.deepEqual(await serverControl('stop'), { running: false, port });
    assert.deepEqual(await serverControl('stop'), { running: false, port });
  } finally {
    if (other.listening) await new Promise(resolve => other.close(resolve));
    await controller?.serverControl('stop');
    await store?.closeLibrary();
    await cleanup();
  }
});
