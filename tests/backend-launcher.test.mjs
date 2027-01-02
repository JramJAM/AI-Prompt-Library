// SPDX-FileCopyrightText: 2026 JramJAM
// SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { chmod, copyFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { createServer } from 'node:net';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { assets, assetURL } from '../src/assets.mjs';
import { catalog } from './themes.mjs';
import { isolate } from './backend-fixture.mjs';

const root = resolve(import.meta.dirname, '..');
const app = join(root, 'src');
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
  const options = {
    cwd: root, windowsHide: true, timeout: 30000, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PROMPT_LIBRARY_DATA: data, PROMPT_LIBRARY_PORT: String(port) },
  };
  const child = cmd
    ? spawn('cmd.exe', ['/d', '/c', 'call "JAM Prompt Library Server.cmd" -NoBrowser'],
      { ...options, windowsVerbatimArguments: true })
    : spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File',
      'src/Start JAM Prompt Library.ps1', '-NoBrowser'], options);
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
    for (const name of ['assets.mjs', 'server.mjs', 'http-server.mjs', 'store.mjs', 'storage-worker.mjs', 'library.mjs']) {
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

const linux = process.platform === 'linux';
test(linux ? 'Linux browser server uses isolated data and preserves local and forwarded requests'
  : 'Windows launchers isolate data, reuse the correct server and preserve local and forwarded requests',
  { skip: !linux && process.platform !== 'win32' }, async () => {
    let port = linux ? 0 : await freePort();
    let child;
    const { dir: data, cleanup } = await isolate('JAM browser é & (test) ');
    const paths = [app, data].join('\n');
    const instance = createHash('sha256').update(linux ? paths : paths.toLowerCase()).digest('hex');
    const get = (...args) => localRequest(port, ...args);
    const ours = async () => {
      try { return JSON.parse((await get('/api/status')).data).instance === instance; }
      catch { return false; }
    };
    try {
      if (linux) {
        child = spawn(process.execPath, [join(app, 'server.mjs')], {
          cwd: data, env: { ...process.env, PROMPT_LIBRARY_DATA: data, PROMPT_LIBRARY_PORT: '0' },
        });
        const [output] = await once(child.stdout, 'data', { signal: AbortSignal.timeout(10000) });
        port = Number(output.toString().trim());
        assert.ok(await ours());
      } else {
        const start = await launch(data, port, true);
        assert.equal(start.code, 0, start.output);
        assert.ok(await ours(), start.output);
        assert.equal((await launch(data, port)).code, 0);
        const other = await launch(join(data, 'other'), port);
        assert.notEqual(other.code, 0);
        assert.match(other.output, /another app or library/i);
      }
      assert.equal((await get('/api/server/start', post, '{}')).status, 404);
      assert.equal((await get('/api/shutdown', post, '{"instance":"different"}')).status, 409);
      const library = await get('/api/library');
      assert.equal(library.status, 200);
      assert.equal(library.headers['cache-control'], 'no-store');
      assert.match(library.headers['content-security-policy'], /frame-ancestors 'none'/);
      assert.equal(JSON.parse(library.data).prompts.length, 6);
      assert.deepEqual(JSON.parse((await get('/api/library?revision=0')).data), { unchanged: true });
      for (const [path, [file, type]] of assets) {
        const asset = await get(path);
        assert.equal(asset.headers['content-type'], type);
        assert.equal(asset.data, await readFile(assetURL(file), 'utf8'));
      }
      const themes = '/api/themes';
      const state = JSON.parse((await get(themes)).data);
      assert.equal(state.personal.text, null);
      const command = JSON.stringify({ action: 'add', text: JSON.stringify(catalog),
        revisions: { defaults: state.defaults.revision, personal: null } });
      assert.equal((await get(themes, {}, command)).status, 403);
      assert.equal((await get(themes, { ...post, origin: 'https://other.invalid' }, command)).status, 403);
      const saved = await get(themes, post, command);
      assert.equal(saved.status, 200);
      assert.equal((await get(themes)).data, saved.data);
      assert.equal(JSON.parse(JSON.parse(saved.data).personal.text).Source, 'https://github.com/JramJAM');
      assert.equal((await get(themes, post, command)).status, 409);
      assert.equal((await get('/appearance-v2/color-themes.json')).status, 404);
      assert.equal((await get('/data/appearance-v2/color-themes.json')).status, 404);
      for (const path of ['/data/library.json', '/assets/JAM%20Themes.json', '/data/User%20Themes.json', '/User%20Themes.json']) {
        assert.equal((await get(path)).status, 404);
      }
      assert.equal((await get('/api/library', { host: 'other.invalid' })).status, 403);
      const short = 'example:8765';
      assert.equal((await get('/api/library', { host: short })).status, 403);
      for (const host of [short, '127.0.0.1:' + port]) {
        const forwarded = { host, 'x-forwarded-host': short, origin: 'http://' + short };
        assert.equal((await get('/api/library', forwarded)).status, 200);
        assert.equal((await get('/api/library', { ...post, ...forwarded }, '{"action":"sharing"}')).status, 403);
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
        if (child?.exitCode === null && child.signalCode === null) {
          const exit = once(child, 'exit');
          child.kill();
          await exit;
        }
        await cleanup();
      }
    }
  });

test('Linux shares a crash-safe lock between working directories and isolates XDG state',
  { skip: !linux }, async () => {
    const { dir, cleanup } = await isolate('JAM storage 資料 ');
    const cwd = join(dir, 'Read only');
    const data = join(dir, 'Data', 'jam-ai-prompt-library');
    const database = join(data, 'library.json');
    const state = join(dir, 'State', 'jam-ai-prompt-library');
    const lock = createServer();
    let child;
    try {
      await mkdir(cwd, { mode: 0o500 });
      lock.listen('\0ai-prompt-library-' + createHash('sha256').update(database).digest('hex'));
      await once(lock, 'listening');
      child = spawn(process.execPath, [join(app, 'server.mjs')], {
        cwd, env: {
          ...process.env, HOME: dir, XDG_DATA_HOME: join(dir, 'Data'), XDG_STATE_HOME: join(dir, 'State'),
          PROMPT_LIBRARY_DATA: '', PROMPT_LIBRARY_PORT: '0',
        },
      });
      const [output] = await once(child.stdout, 'data', { signal: AbortSignal.timeout(10000) });
      const port = Number(output.toString().trim());
      const get = (...args) => localRequest(port, ...args);
      for (let i = 0; i < 100 && !await stat(data).catch(() => null); i++) await delay(20);
      assert.equal((await stat(data)).mode & 0o777, 0o700);
      await delay(100);
      await assert.rejects(stat(database), { code: 'ENOENT' });
      assert.equal((await get('/api/status')).status, 200);
      await new Promise(resolve => lock.close(resolve));
      const library = JSON.parse((await get('/api/library')).data);
      assert.equal(library.prompts.length, 6);
      assert.equal((await stat(database)).mode & 0o777, 0o600);
      await writeFile(join(data, 'backups'), 'blocked');
      assert.equal((await get('/api/library', post, JSON.stringify({
        action: 'import', revision: 0, values: { mode: 'merge', library },
      }))).status, 500);
      assert.equal((await stat(state)).mode & 0o777, 0o700);
      assert.equal((await stat(join(state, 'server-error.log'))).mode & 0o777, 0o600);
      await assert.rejects(stat(join(data, 'server-error.log')), { code: 'ENOENT' });
      const exit = once(child, 'exit', { signal: AbortSignal.timeout(10000) });
      child.kill('SIGTERM');
      assert.deepEqual(await exit, [0, null]);
    } finally {
      if (lock.listening) await new Promise(resolve => lock.close(resolve));
      if (child?.exitCode === null && child.signalCode === null) {
        const exit = once(child, 'exit');
        child.kill('SIGKILL');
        await exit;
      }
      await chmod(cwd, 0o700);
      await cleanup();
    }
  });
