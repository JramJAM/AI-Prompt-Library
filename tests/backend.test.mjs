// SPDX-FileCopyrightText: 2026 JramJAM
// SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { chmod, link, mkdir, readdir, readFile, rename, stat, symlink, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { applyAction, newLibrary, purgeExpired, readLibrary } from '../src/library.mjs';
import { pathToFileURL } from 'node:url';
import { copyApp, isolate } from './backend-fixture.mjs';
import { catalog } from './themes.mjs';

async function fixture(t, copy = false) {
  const { dir, cleanup } = await isolate('JAM storage é ');
  const stores = [];
  t.after(async () => {
    try { await Promise.all(stores.map(store => store.closeLibrary())); }
    finally { await cleanup(); }
  });
  const module = copy ? pathToFileURL(join(await copyApp(dir), 'store.mjs')).href : '../src/store.mjs';
  async function open() {
    const previous = process.env.PROMPT_LIBRARY_DATA;
    try {
      process.env.PROMPT_LIBRARY_DATA = dir;
      const store = await import(module + '?' + randomUUID());
      stores.push(store);
      return store;
    } finally {
      if (previous === undefined) delete process.env.PROMPT_LIBRARY_DATA;
      else process.env.PROMPT_LIBRARY_DATA = previous;
    }
  }
  return { dir, open, database: join(dir, 'library.json') };
}

test('model preserves separate histories, labels, exact text and nested folder moves', () => {
  const model = newLibrary();
  const action = (action, id, values) => applyAction(model, { action, id, values }, randomUUID);
  const parentId = action('saveFolder', null, { name: 'Parent', parentId: null });
  const folderId = action('saveFolder', null, { name: 'Child', parentId });
  assert.throws(() => action('moveFolder', parentId, { parentId: folderId }), /inside itself/);
  const categoryId = action('saveCategory', null, { name: 'Sample', color: 'slate' });
  const fields = { title: 'Example', folderId, categoryId, prompt: 'A\r\nB\nC\r', template: 'Plan' };
  const id = action('savePrompt', null, fields);
  action('savePrompt', id, { ...fields, prompt: 'D' });
  action('nameVersion', id, { field: 'prompt', version: 0, label: 'Original' });
  action('restore', id, { field: 'prompt', version: 0 });
  action('favorite', id);
  action('pin', id);
  action('deleteFolder', folderId);
  action('deleteCategory', categoryId);
  const prompt = readLibrary(model).prompts.at(-1);
  assert.equal(prompt.folderId, parentId);
  assert.equal(prompt.categoryId, null);
  assert.equal(prompt.template.length, 1);
  assert.deepEqual(prompt.prompt.map(item => item.text), [fields.prompt, 'D', fields.prompt]);
  assert.equal(prompt.prompt[0].label, 'Original');
  assert.ok(prompt.favorite && prompt.pinned);
  action('deletePrompt', id);
  action('restorePrompt', id);
  assert.equal(model.prompts.at(-1).trashedAt, undefined);
  action('deletePrompt', id);
  const expiry = Date.parse(model.prompts.at(-1).trashedAt) + 30 * 86400000;
  assert.equal(purgeExpired(model, expiry - 1), false);
  assert.equal(purgeExpired(model, expiry), true);
  assert.equal(model.prompts.some(item => item.id === id), false);
});

test('legacy data loads safely while malformed collections, cycles and revisions fail validation', () => {
  const library = newLibrary();
  delete library.stories;
  delete library.revision;
  assert.deepEqual(readLibrary(library).stories, []);
  assert.equal(readLibrary(library).revision, 0);
  for (const revision of [-1, '1', 0.5, null, 2 ** 53]) assert.throws(() => readLibrary({ ...library, revision }));
  assert.throws(() => readLibrary({ ...library, prompts: [...library.prompts, library.prompts[0]] }));
  library.folders[0].parentId = library.folders[1].id;
  assert.throws(() => readLibrary(library), /cycle/);
});

test('unknown legacy metadata is backed up before the first rewrite only', async t => {
  const { dir, open, database } = await fixture(t);
  const original = { ...newLibrary(), extraMetadata: 'Legacy data' };
  delete original.stories;
  delete original.revision;
  const bytes = JSON.stringify(original, null, 2);
  await writeFile(database, bytes);
  const { libraryRequest } = await open();
  assert.equal((await libraryRequest()).status, 200);
  assert.deepEqual(await readdir(dir), ['library.json']);
  for (const revision of [0, 1]) {
    assert.equal((await libraryRequest({ revision, action: 'pin', id: original.prompts[0].id })).status, 200);
  }
  const backups = join(dir, 'backups');
  const names = await readdir(backups);
  assert.equal(names.length, 1);
  assert.match(names[0], /^before-upgrade-/);
  assert.equal(await readFile(join(backups, names[0]), 'utf8'), bytes);
});

test('independent workers serialize competing writes, refresh cheaply and drain before shutdown', async t => {
  const { open, database } = await fixture(t);
  const first = await open();
  const second = await open();
  const reads = await Promise.all([first.libraryRequest(), second.libraryRequest()]);
  assert.equal(reads[0].status, 200);
  assert.deepEqual(reads[0], reads[1]);
  const revision = reads[0].body.revision;
  assert.deepEqual((await second.libraryRequest(undefined, String(revision))).body, { unchanged: true });
  const actions = ['favorite', 'pin'].map(action => ({ revision, action, id: reads[0].body.prompts[0].id }));
  const writes = await Promise.all([first.libraryRequest(actions[0]), second.libraryRequest(actions[1])]);
  assert.deepEqual(writes.map(item => item.status).sort(), [200, 409]);
  assert.deepEqual(writes[0].body.library, writes[1].body.library);
  const { library } = writes[0].body;
  assert.equal(library.revision, revision + 1);
  const lastWrite = first.libraryRequest({ ...actions[0], revision: library.revision });
  await first.closeLibrary();
  assert.equal((await lastWrite).status, 200);
  assert.equal((await first.libraryRequest()).status, 503);
  assert.equal(JSON.parse(await readFile(database)).revision, revision + 2);
  assert.equal((await second.libraryRequest()).body.revision, revision + 2);
});

const revisions = ({ defaults, personal }) => ({ defaults: defaults.revision, personal: personal.revision });
const add = (state, themes) => ({ action: 'add', text: JSON.stringify({ themes }), revisions: revisions(state) });
const remove = (state, ...ids) => ({ action: 'remove', ids, revisions: revisions(state) });
const items = source => source.text === null ? [] : JSON.parse(source.text).themes;
const batch = (count, prefix) => Array.from({ length: count }, (_, i) =>
  ({ ...catalog.themes[i % catalog.themes.length], id: prefix + i }));
const readJSON = async file => JSON.parse(await readFile(file, 'utf8'));

async function themeFixture(t) {
  const context = await fixture(t, true);
  const { dir, open } = context;
  const jam = join(dir, 'app', 'assets', 'JAM Themes.json');
  const personal = join(dir, 'User Themes.json');
  const store = await open();
  const get = async command => {
    const { status, body } = await store.themeRequest(command);
    assert.equal(status, 200, body.error);
    return body;
  };
  assert.equal((await get()).defaults.revision, null);
  return { ...context, ...store, get, jam, personal };
}

test('replacing only JAM changes the full default set, without moving, masking or regenerating user files', async t => {
  const { dir, jam, personal, get, themeRequest } = await themeFixture(t);
  const old = join(dir, 'appearance-v2', 'color-themes.json');
  await mkdir(join(dir, 'appearance-v2'));
  const prior = JSON.stringify({ themes: batch(2, 'obsolete') });
  await writeFile(old, prior);
  const initial = await get();
  assert.deepEqual(items(initial.defaults), []);
  assert.deepEqual(items(initial.personal), []);
  const original = JSON.stringify({ extension: 'keep', themes: batch(10, 'jam') });
  await writeFile(jam, original);
  const fresh = await get();
  await get(add(fresh, items(fresh.defaults)));
  await assert.rejects(stat(personal), { code: 'ENOENT' });
  const installed = await get(add(fresh, batch(3, 'mine')));
  assert.equal(items(installed.defaults).length, 10);
  assert.equal(items(installed.personal).length, 3);
  assert.equal(await readFile(jam, 'utf8'), original);
  const saved = await readFile(personal, 'utf8');
  assert.equal(JSON.parse(saved).Source, 'https://github.com/JramJAM');
  assert.deepEqual(JSON.parse(saved).themes[0].metadata, catalog.themes[0].metadata);
  if (process.platform === 'linux') assert.equal((await stat(personal)).mode & 0o777, 0o600);
  const after = await get(remove(installed, 'jam0', 'jam1'));
  assert.equal(items(after.defaults).length, 8);
  assert.equal((await readJSON(jam)).extension, 'keep');
  assert.equal((await readJSON(jam)).Source, 'https://github.com/JramJAM');
  const four = batch(4, 'other');
  four[0].name = 'Changed';
  four[0].swatches = { ...four[0].swatches, s1: '#112244' };
  await writeFile(jam, JSON.stringify({ themes: four }));
  assert.equal((await themeRequest(remove(after, 'mine0'))).status, 409);
  const swapped = await get();
  assert.equal(items(swapped.defaults).length + items(swapped.personal).length, 7);
  assert.equal(items(swapped.defaults)[0].swatches.s1, '#112244');
  await writeFile(jam, original);
  assert.deepEqual(await get(), installed);
  assert.equal(await readFile(personal, 'utf8'), saved);
  assert.equal(await readFile(old, 'utf8'), prior);
  const cleared = await get(remove(installed, ...[...items(installed.defaults), ...items(installed.personal)].map(t => t.id)));
  for (const file of [jam, personal]) assert.deepEqual((await readJSON(file)).themes, []);
  assert.deepEqual(await get(), cleared);
});

test('personal overrides are independent, stale ownership conflicts and removing an override reveals the original', async t => {
  const { jam, personal, get, themeRequest } = await themeFixture(t);
  const original = JSON.stringify({ themes: batch(2, 'jam') });
  await writeFile(jam, original);
  const state = await get();
  const overrides = batch(2, 'JAM');
  overrides[0].name = 'Another edition';
  overrides[1].id = 'other';
  const changed = await get(add(state, overrides));
  assert.equal(items(changed.personal).length, 2);
  assert.equal((await themeRequest(remove(state, 'jam0'))).status, 409);
  assert.equal((await themeRequest(remove(changed, 'jam0'))).status, 409);
  await get(remove(changed, 'JAM0'));
  assert.equal(await readFile(jam, 'utf8'), original);
  assert.deepEqual((await readJSON(personal)).themes.map(t => t.id), ['other']);
});

test('theme changes serialize across workers and never replace prompts or unrelated metadata', async t => {
  const { open, database, personal, libraryRequest, get, themeRequest } = await themeFixture(t);
  const second = await open();
  const prompts = await libraryRequest();
  const before = await readFile(database);
  await writeFile(personal, '{"Source":"old","custom":{"x":1},"themes":[]}');
  const state = await get();
  const writes = await Promise.all([themeRequest, second.themeRequest].map((request, i) =>
    request(add(state, [catalog.themes[i]]))));
  assert.deepEqual(writes.map(item => item.status).sort(), [200, 409]);
  assert.deepEqual(await (await open()).themeRequest(), writes.find(item => item.status === 200));
  assert.deepEqual((await readJSON(personal)).custom, { x: 1 });
  assert.deepEqual(await libraryRequest(), prompts);
  assert.deepEqual(await readFile(database), before);
});

test('bad, missing or read-only sources are isolated and a failed mixed removal preserves both files', async t => {
  const { jam, personal, get, themeRequest, libraryRequest } = await themeFixture(t);
  const empty = await get();
  for (const bad of [null, {}, { text: '{}', revision: null }, { ...add(empty, []), text: '{}' }]) {
    assert.equal((await themeRequest(bad)).status, 400);
  }
  const huge = ' '.repeat(16 * 1024 * 1024 + 1);
  assert.equal((await themeRequest({ ...add(empty, []), text: huge })).status, 413);
  const mine = await get(add(empty, batch(1, 'user')));
  await assert.rejects(stat(jam), { code: 'ENOENT' });
  const invalid = Buffer.from([0xff]);
  for (const file of [jam, personal]) {
    const key = file === jam ? 'defaults' : 'personal';
    for (const bytes of [Buffer.from('{"private":"example"}'), invalid, Buffer.from(huge)]) {
      await writeFile(file, bytes);
      const state = await get();
      assert.equal(state[key].error, 'unreadable');
      assert.equal(state[key].text, null);
      if (file === personal) {
        assert.equal((await themeRequest(add(state, batch(1, 'b')))).status, 422);
      } else {
        assert.equal(state.personal.text, mine.personal.text);
      }
      assert.deepEqual(await readFile(file), bytes);
    }
    if (file === jam) {
      await get(add(await get(), batch(1, 'extra')));
      await writeFile(jam, JSON.stringify({ themes: batch(2, 'default') }));
    } else {
      await get(remove(await get(), 'default0'));
      assert.equal((await readJSON(jam)).themes.length, 1);
      await writeFile(personal, mine.personal.text);
    }
  }
  const state = await get();
  for (const file of [jam, personal]) {
    await chmod(file, 0o444);
    try {
      assert.ok((await themeRequest(remove(state, 'user0', 'default1'))).status >= 400);
      assert.deepEqual(await get(), state);
    } finally { await chmod(file, 0o600); }
  }
  await unlink(personal);
  await link(jam, personal);
  assert.ok((await get()).personal.error);
  await unlink(personal);
  if (process.platform === 'linux') {
    await symlink(jam, personal);
    assert.ok((await get()).personal.error);
    assert.equal((await themeRequest(add(await get(), batch(1, 'b')))).status, 422);
  }
  assert.equal((await libraryRequest()).status, 200);
});

test('story ordering, undo and import conflicts survive saving and reopening', async t => {
  const { open, database, dir } = await fixture(t);
  const store = await open();
  let model = (await store.libraryRequest()).body;
  async function change(action, id, values, expected = 200) {
    const result = await store.libraryRequest({ revision: model.revision, action, id, values });
    assert.equal(result.status, expected);
    if (result.status === 200) model = result.body.library;
    return result.body;
  }
  const { id } = await change('createStory', null, { title: 'Example story' });
  await change('addStep', id, { text: 'First' });
  await change('addStep', id, { text: 'Second' });
  const [first, second] = model.stories[0].steps;
  await change('moveStep', id, { stepId: second.id, beforeId: first.id });
  assert.equal(model.stories[0].steps[0].text, 'Second');
  const { undoToken } = await change('deleteStory', id);
  await change('undoStory', null, { token: 'invalid' }, 409);
  await change('undoStory', null, { token: undoToken });
  assert.equal(model.stories.length, 1);
  const before = await readFile(database);
  const incoming = structuredClone(model);
  incoming.stories[0].title = 'Different story';
  incoming.prompts[0].title = 'Different prompt';
  incoming.categories[0].name = 'Different category';
  incoming.folders.reverse();
  await change('import', null, { mode: 'replace', library: incoming }, 400);
  await change('import', null, { mode: 'merge', library: { ...incoming, stories: null } }, 400);
  assert.deepEqual(await readFile(database), before);
  assert.deepEqual(await readdir(dir), ['library.json']);
  await change('import', null, { mode: 'merge', library: incoming });
  assert.equal(model.stories.length, 2);
  assert.equal(model.prompts.length, 8);
  assert.equal(model.categories.length, 5);
  const backupDir = join(dir, 'backups');
  const [backup] = await readdir(backupDir);
  assert.match(backup, /^before-import-.*\.json$/);
  assert.deepEqual(await readFile(join(backupDir, backup)), before);
  await change('import', null, { mode: 'merge', library: incoming });
  assert.equal(model.stories.length, 2);
  assert.equal(model.prompts.length, 8);
  await change('import', null, { mode: 'replace', library: incoming, confirm: true });
  assert.equal(model.stories.length, 1);
  assert.equal(model.stories[0].title, incoming.stories[0].title);
  assert.equal((await readdir(backupDir)).length, 3);
  await store.closeLibrary();
  assert.deepEqual((await (await open()).libraryRequest()).body, model);
});

test('damaged, interrupted and blocked writes preserve the original file and reveal no private text', async t => {
  const { dir, open, database } = await fixture(t);
  const { libraryRequest } = await open();
  const pending = database + '.next';
  await writeFile(pending, 'unfinished');
  assert.equal((await libraryRequest()).status, 422);
  const damage = 'private unfinished record';
  await writeFile(database, damage);
  const result = await libraryRequest();
  assert.equal(result.status, 422);
  assert.ok(!JSON.stringify(result).includes(damage));
  assert.equal(await readFile(database, 'utf8'), damage);
  const good = newLibrary();
  await writeFile(database, JSON.stringify(good));
  assert.equal((await libraryRequest()).status, 200);
  await writeFile(join(dir, 'backups'), 'unrelated');
  const blocked = await libraryRequest({ revision: 0, action: 'import', values: { mode: 'merge', library: good } });
  assert.equal(blocked.status, 500);
  assert.equal(await readFile(database, 'utf8'), JSON.stringify(good));
  assert.equal(await readFile(pending, 'utf8'), 'unfinished');
  assert.equal(await readFile(join(dir, 'backups'), 'utf8'), 'unrelated');
});

test('Linux keeps differently cased files and symbolic links intact and protects import snapshots',
  { skip: process.platform !== 'linux' }, async t => {
    const { dir, open, database } = await fixture(t);
    const { libraryRequest } = await open();
    const library = newLibrary();
    const bytes = JSON.stringify(library);
    const other = join(dir, 'Library.JSON');
    await writeFile(other, bytes);
    assert.equal((await libraryRequest()).status, 422);
    await assert.rejects(stat(database), { code: 'ENOENT' });
    await symlink(other, database);
    assert.equal((await libraryRequest()).status, 503);
    await rename(database, join(dir, 'link'));
    await rename(other, database);
    assert.equal((await libraryRequest()).status, 200);
    const replace = { revision: 0, action: 'import', values: { mode: 'replace', library, confirm: true } };
    if (process.getuid() !== 0) {
      await chmod(database, 0o400);
      assert.equal((await libraryRequest(replace)).status, 500);
      assert.equal(await readFile(database, 'utf8'), bytes);
      await chmod(database, 0o600);
    }
    assert.equal((await libraryRequest(replace)).status, 200);
    const backups = join(dir, 'backups');
    const [snapshot] = await readdir(backups);
    assert.equal((await stat(backups)).mode & 0o777, 0o700);
    assert.equal((await stat(join(backups, snapshot))).mode & 0o777, 0o600);
    assert.equal(await readFile(join(backups, snapshot), 'utf8'), bytes);
  });
