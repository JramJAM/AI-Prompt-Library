// SPDX-FileCopyrightText: 2027 JramJAM
// SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { isolate } from './backend-fixture.mjs';

async function fixture(t) {
  const { dir, cleanup } = await isolate('JAM shared é ');
  const clients = new Map();
  t.after(async () => {
    try { await Promise.all([...clients.values()].map(client => client.closeLibrary())); }
    finally { await cleanup(); }
  });
  async function open(device) {
    await clients.get(device)?.closeLibrary();
    const previous = process.env.PROMPT_LIBRARY_DATA;
    try {
      process.env.PROMPT_LIBRARY_DATA = join(dir, device);
      const client = await import('../src/store.mjs?' + randomUUID());
      clients.set(device, client);
      return client.libraryRequest;
    } finally {
      if (previous === undefined) delete process.env.PROMPT_LIBRARY_DATA;
      else process.env.PROMPT_LIBRARY_DATA = previous;
    }
  }
  return { open, path: join(dir, 'Common library.json') };
}

function command({ revision, shared }, action, values, id) {
  return { revision, shared, action, values, id };
}

async function saved(response) {
  const { status, body } = await response;
  assert.equal(status, 200, body.error);
  return body.library;
}

function contents({ shared, ...library }) {
  return library;
}

test('two profiles share changes, serialize simultaneous writes and reopen independently', async t => {
  const { open, path } = await fixture(t);
  const a = await open('first'), b = await open('second');
  const localA = await saved(a(command((await a()).body, 'createStory', { title: 'Moon garden' })));
  const localB = (await b()).body;
  const first = await saved(a(command(localA, 'sharing', { mode: 'create', path })));
  assert.deepEqual(contents(first), localA);
  assert.ok(first.shared.id && first.shared.stamp);
  assert.ok((await b(command(localB, 'sharing', { mode: 'create', path }))).status >= 400);
  assert.deepEqual((await b()).body, localB);
  const second = await saved(b(command(localB, 'sharing', { mode: 'connect', path })));
  assert.deepEqual(contents(second), localA);
  assert.deepEqual((await b(undefined, second.shared.stamp)).body, { unchanged: true });
  assert.notEqual(first.shared.id, second.shared.id);
  assert.equal((await a(command(second, 'createStory', { title: 'Wrong connection' }))).status, 409);

  const clients = [a, b], bases = [first, second];
  const actions = [['favorite', {}, first.prompts[0].id], ['createStory', { title: 'Star map' }]];
  const writes = await Promise.all(clients.map((request, i) => request(command(bases[i], ...actions[i]))));
  assert.deepEqual(writes.map(write => write.status).sort(), [200, 409]);
  const stale = writes.findIndex(write => write.status === 409);
  const latest = writes[stale].body.library;
  assert.deepEqual(contents(latest), contents(writes[1 - stale].body.library));
  assert.equal(latest.revision, first.revision + 1);
  const merged = await saved(clients[stale](command(latest, ...actions[stale])));
  assert.equal(merged.prompts[0].favorite, !first.prompts[0].favorite);
  assert.equal(merged.stories.at(-1).title, 'Star map');
  assert.deepEqual(JSON.parse(await readFile(path, 'utf8')), contents(merged));
  assert.deepEqual(contents((await a(undefined, first.shared.stamp)).body), contents(merged));
  const restarted = await open('second');
  const current = (await restarted()).body;
  assert.deepEqual(contents(current), contents(merged));
  assert.deepEqual(await saved(restarted(command(current, 'sharing', { mode: 'disable' }))), localB);
  const reopened = await open('second');
  assert.deepEqual((await reopened()).body, localB);
  const stillShared = (await a()).body;
  assert.equal(stillShared.shared.id, first.shared.id);
  assert.deepEqual(contents(stillShared), contents(merged));
  assert.deepEqual(await saved(a(command(stillShared, 'sharing', { mode: 'disable' }))), localA);
  assert.ok((await a(command(first, 'deletePrompt', {}, first.prompts[0].id))).status >= 400);
  assert.deepEqual((await a()).body, localA);
  assert.deepEqual(JSON.parse(await readFile(path, 'utf8')), contents(merged));
});

test('same-revision external edits invalidate polling and stale saves', async t => {
  const { open, path } = await fixture(t);
  const request = await open('first');
  const local = (await request()).body;
  for (const unsafe of ['relative.json', path + '.txt', join(path, '..', 'first', 'library.json')]) {
    assert.equal((await request(command(local, 'sharing', { mode: 'create', path: unsafe }))).status, 400);
  }
  const first = await saved(request(command(local, 'sharing', { mode: 'create', path })));
  const external = JSON.parse(await readFile(path, 'utf8'));
  external.prompts[0].title = 'Remote edit';
  const bytes = JSON.stringify(external);
  await writeFile(path, bytes);
  const changed = (await request(undefined, first.shared.stamp)).body;
  assert.notEqual(changed.shared.stamp, first.shared.stamp);
  assert.deepEqual(contents(changed), external);
  const stale = await request(command(first, 'deletePrompt', {}, first.prompts[0].id));
  assert.equal(stale.status, 409);
  assert.deepEqual(stale.body.library, changed);
  assert.equal(await readFile(path, 'utf8'), bytes);
});

test('missing and corrupt shares block writes, recover on reconnect and permit offline disable', async t => {
  const { open, path } = await fixture(t);
  const request = await open('first');
  const local = (await request()).body;
  const first = await saved(request(command(local, 'sharing', { mode: 'create', path })));
  const edit = command(first, 'createStory', { title: 'Rain garden' });
  await rename(path, path + '.offline');
  const restarted = await open('first');
  assert.deepEqual(await restarted(undefined, 'maintenance'), { status: 200, body: { unchanged: true } });
  for (const result of [await restarted(), await restarted(edit)]) {
    assert.ok(result.status >= 400);
    assert.equal(result.body.sharingId, first.shared.id);
  }
  await assert.rejects(readFile(path), { code: 'ENOENT' });
  await rename(path + '.offline', path);
  assert.deepEqual((await restarted()).body, first);
  const next = await saved(restarted(edit));
  await writeFile(path, '{broken');
  const corrupt = await restarted(undefined, next.shared.stamp);
  assert.ok(corrupt.status >= 400);
  assert.equal(corrupt.body.sharingId, next.shared.id);
  assert.ok((await restarted(command(next, 'deleteStory', {}, next.stories.at(-1).id))).status >= 400);
  assert.deepEqual(await saved(restarted(command(next, 'sharing', { mode: 'disable' }))), local);
  assert.equal(await readFile(path, 'utf8'), '{broken');
});
