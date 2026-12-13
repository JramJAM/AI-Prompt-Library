import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { copyFile, readFile, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { createServer } from 'node:net';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { assets } from '../App/assets.mjs';
import { isolate } from './backend-fixture.mjs';

const root = resolve(import.meta.dirname, '..');
const app = join(root, 'App');
const post = { 'Content-Type': 'application/json', 'X-Prompt-Library': '1' };

async function freePort() {
  const socket = createServer();
  socket.listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const port = socket.address().port;
  await new Promise(resolve => socket.close(resolve));
  return port;
}

function launch(data, port, cmd = false) {
  const args = cmd ? ['/d', '/c', 'call "Start AI Prompt Library.cmd" -NoBrowser']
    : ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(app, 'Start AI Prompt Library.ps1'), '-NoBrowser'];
  const child = spawn(cmd ? 'cmd.exe' : 'powershell.exe', args, {
    cwd: root, windowsHide: true, timeout: 30000,
    windowsVerbatimArguments: cmd, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PROMPT_LIBRARY_DATA: data, PROMPT_LIBRARY_PORT: String(port) },
  });
  let output = '';
  child.stdout.on('data', text => { output += text; });
  child.stderr.on('data', text => { output += text; });
  return once(child, 'exit').then(([code]) => ({ code, output }));
}

function localRequest(port, path, headers, body) {
  return new Promise((resolve, reject) => {
    const operation = request({
      host: '127.0.0.1', port, path, headers, agent: false, method: body === undefined ? 'GET' : 'POST',
      signal: AbortSignal.timeout(5000),
    }, async response => {
      let data = '';
      response.setEncoding('utf8');
      for await (const chunk of response) data += chunk;
      resolve({ status: response.statusCode, headers: response.headers, data });
    });
    operation.on('error', reject);
    operation.end(body);
  });
}

test('incomplete application files show recovery instructions instead of an empty page', async () => {
  const { dir, cleanup } = await isolate('JAM missing files ');
  let child;
  try {
    for (const name of ['assets.mjs', 'server.mjs', 'store.mjs', 'storage-worker.mjs', 'library.mjs']) {
      await copyFile(join(app, name), join(dir, name));
    }
    child = spawn(process.execPath, ['server.mjs'], {
      cwd: dir, windowsHide: true,
      env: { ...process.env, PROMPT_LIBRARY_DATA: join(dir, 'data'), PROMPT_LIBRARY_PORT: '0' },
    });
    const [output] = await once(child.stdout, 'data', { signal: AbortSignal.timeout(10000) });
    const port = Number(output.toString().trim());
    const response = await localRequest(port, '/');
    assert.equal(response.status, 500);
    assert.match(response.data, /Extract the entire application folder/);
    assert.ok(!response.data.includes(dir));
    const exit = once(child, 'exit', { signal: AbortSignal.timeout(10000) });
    await localRequest(port, '/api/shutdown', post, '{}');
    assert.equal((await exit)[0], 0);
  } finally {
    if (child?.exitCode === null && child.signalCode === null) {
      const exit = once(child, 'exit');
      child.kill();
      await exit;
    }
    await cleanup();
  }
});

test('Windows launchers isolate data, reuse the correct server and preserve local and forwarded requests',
  { skip: process.platform !== 'win32' }, async () => {
    const port = await freePort();
    const { dir: data, cleanup } = await isolate('JAM browser é ');
    const instance = createHash('sha256').update([app, data].join('\n').toLowerCase()).digest('hex');
    const get = (...args) => localRequest(port, ...args);
    const ours = async () => {
      try { return JSON.parse((await get('/api/status')).data).instance === instance; }
      catch { return false; }
    };
    try {
      const start = await launch(data, port, true);
      assert.equal(start.code, 0, start.output);
      assert.ok(await ours(), start.output);
      assert.equal((await launch(data, port)).code, 0);
      const other = await launch(join(data, 'other'), port);
      assert.notEqual(other.code, 0);
      assert.match(other.output, /another app or library/i);
      const library = await get('/api/library');
      assert.equal(library.status, 200);
      assert.equal(library.headers['cache-control'], 'no-store');
      assert.match(library.headers['content-security-policy'], /frame-ancestors 'none'/);
      assert.equal(JSON.parse(library.data).prompts.length, 6);
      assert.deepEqual(JSON.parse((await get('/api/library?revision=0')).data), { unchanged: true });
      for (const [path, [file, type]] of assets) {
        const asset = await get(path);
        assert.equal(asset.headers['content-type'], type);
        assert.equal(asset.data, await readFile(join(app, 'public', file), 'utf8'));
      }
      assert.equal((await get('/data/library.json')).status, 404);
      assert.equal((await get('/api/library', { host: 'other.invalid' })).status, 403);
      const short = 'example:8765';
      assert.equal((await get('/api/library', { host: short })).status, 403);
      for (const host of [short, '127.0.0.1:' + port]) {
        const forwarded = { host, 'x-forwarded-host': short, origin: 'http://' + short };
        assert.equal((await get('/api/library', forwarded)).status, 200);
        assert.equal((await get('/api/library', { ...forwarded, origin: 'http://other.invalid' })).status, 403);
      }
      assert.equal((await get('/api/library', { origin: 'null' })).status, 403);
      assert.equal((await get('/api/library', { 'sec-fetch-site': 'cross-site' })).status, 403);
      assert.equal((await get('/api/shutdown', { ...post, origin: 'https://other.invalid' }, '{}')).status, 403);
      assert.equal((await get('/api/shutdown', {}, '{}')).status, 403);
      assert.equal((await get('/api/library', post, '{')).status, 400);
      const tailnet = 'example.test.ts.net:8765';
      const forwarded = await get('/api/library', { host: tailnet, origin: 'http://' + tailnet, ...post },
        JSON.stringify({ revision: 0, action: 'createStory', values: { title: 'Example' } }));
      assert.equal(forwarded.status, 200);
      assert.equal(JSON.parse(forwarded.data).library.revision, 1);
      const db = join(data, 'library.json');
      const log = join(data, 'server-error.log');
      await writeFile(log, 'x'.repeat(64 * 1024));
      await writeFile(join(data, 'backups'), 'blocked');
      const blocked = await get('/api/library', post, JSON.stringify({
        action: 'import', revision: 1, values: { mode: 'merge', library: JSON.parse(library.data) },
      }));
      assert.equal(blocked.status, 500);
      const diagnostic = await readFile(log, 'utf8');
      assert.ok(diagnostic.length < 512 && !diagnostic.includes(data));
      assert.match(diagnostic, /Storage unavailable/);
      await writeFile(db, 'synthetic corrupt bytes');
      const failed = await get('/api/library');
      assert.equal(failed.status, 422);
      assert.doesNotMatch(failed.data, /synthetic corrupt bytes/);
      assert.equal(await readFile(db, 'utf8'), 'synthetic corrupt bytes');
    } finally {
      try {
        if (await ours()) {
          const stop = await get('/api/shutdown', post, '{}');
          assert.equal(stop.status, 200);
          for (let i = 0; i < 50 && await ours(); i++) await delay(100);
          assert.equal(await ours(), false, 'Test server must close');
        }
      } finally {
        await cleanup();
      }
    }
  });
