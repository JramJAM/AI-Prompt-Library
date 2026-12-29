// SPDX-FileCopyrightText: 2026 JramJAM
// SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { chmod, link, mkdir, readdir, readFile, rename, stat, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { applyAction, newLibrary, purgeExpired, readLibrary } from '../src/library.mjs';
import { isolate } from './backend-fixture.mjs';
import { catalog } from './themes.mjs';

async function fixture(t) {
  const { dir, cleanup } = await isolate('JAM storage é ');
  const stores = [];
  t.after(async () => {
    try { await Promise.all(stores.map(store => store.closeLibrary())); }
    finally { await cleanup(); }
  });
  async function open() {
    const previous = process.env.PROMPT_LIBRARY_DATA;
    try {
      process.env.PROMPT_LIBRARY_DATA = dir;
      const store = await import('../src/store.mjs?' + randomUUID());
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

test('theme writes are private, atomic and revision-checked across workers without changing prompts', async t => {
  const { dir, open, database } = await fixture(t);
  const previous = join(dir, 'color-themes.json');
  await writeFile(previous, 'preserve original');
  const folder = join(dir, 'appearance-v2');
  const file = join(folder, 'color-themes.json');
  const first = await open();
  const second = await open();
  assert.deepEqual(await first.themeRequest(), { status: 200, body: { text: null, revision: null } });
  assert.deepEqual(await readdir(dir), ['color-themes.json']);
  const text = JSON.stringify({ ...catalog, extra: { keep: true }, Source: 'old' });
  const saved = await first.themeRequest({ text, revision: null });
  assert.equal(saved.status, 200);
  assert.match(saved.body.revision, /^[a-f0-9]{64}$/);
  const result = JSON.parse(saved.body.text);
  assert.equal(result.Source, 'https://github.com/JramJAM');
  assert.deepEqual(result.extra, { keep: true });
  assert.deepEqual(result.themes[0].metadata, catalog.themes[0].metadata);
  assert.equal(await readFile(file, 'utf8'), saved.body.text);
  if (process.platform === 'linux') {
    assert.equal((await stat(folder)).mode & 0o777, 0o700);
    assert.equal((await stat(file)).mode & 0o777, 0o600);
  }
  assert.deepEqual((await readdir(dir)).sort(), ['appearance-v2', 'color-themes.json']);
  assert.deepEqual(await second.themeRequest(), saved);
  const prompts = await second.libraryRequest();
  const before = await readFile(database);
  const writes = await Promise.all([first, second].map((store, i) => store.themeRequest({
    text: JSON.stringify({ ...result, themes: [catalog.themes[i]] }), revision: saved.body.revision,
  })));
  assert.deepEqual(writes.map(item => item.status).sort(), [200, 409]);
  const winner = writes.find(item => item.status === 200);
  assert.deepEqual(await (await open()).themeRequest(), winner);
  assert.deepEqual(await first.libraryRequest(), prompts);
  assert.deepEqual(await readFile(database), before);
  assert.deepEqual(await readdir(folder), ['color-themes.json']);
  assert.equal(await readFile(previous, 'utf8'), 'preserve original');
  await writeFile(file, text);
  assert.equal((await first.themeRequest(winner.body)).status, 409);
  assert.equal(await readFile(file, 'utf8'), text);
});

test('theme storage rejects invalid, oversized and linked files while preserving the originals', async t => {
  const { dir, open } = await fixture(t);
  const folder = join(dir, 'appearance-v2');
  const file = join(folder, 'color-themes.json');
  const { themeRequest, libraryRequest } = await open();
  const save = { text: JSON.stringify(catalog), revision: null };
  for (const bad of [null, {}, { text: save.text }, { text: '{}', revision: null }]) {
    assert.equal((await themeRequest(bad)).status, 400);
  }
  const huge = ' '.repeat(16 * 1024 * 1024 + 1);
  assert.equal((await themeRequest({ ...save, text: huge })).status, 413);
  assert.deepEqual(await readdir(dir), []);
  const other = join(dir, 'other');
  await mkdir(other);
  await symlink(other, folder, process.platform === 'win32' ? 'junction' : 'dir');
  assert.equal((await themeRequest()).status, 503);
  assert.equal((await themeRequest(save)).status, 503);
  assert.deepEqual(await readdir(other), []);
  await rename(folder, join(dir, 'linked-folder'));
  await mkdir(folder);
  const invalid = Buffer.concat([Buffer.from('{"note":"'), Buffer.from([0xff]), Buffer.from('","themes":[]}')]);
  for (const [bytes, status] of [[Buffer.from('{"private":"example"}'), 422], [invalid, 422], [Buffer.from(huge), 413]]) {
    await writeFile(file, bytes);
    for (const command of [undefined, save]) {
      const result = await themeRequest(command);
      assert.equal(result.status, status);
      assert.ok(!JSON.stringify(result).includes('example'));
    }
    assert.deepEqual(await readFile(file), bytes);
  }
  assert.equal((await libraryRequest()).status, 200);
  const target = join(dir, 'original');
  await rename(file, target);
  await writeFile(target, save.text);
  await link(target, file);
  assert.equal((await themeRequest(save)).status, 503);
  if (process.platform === 'linux') {
    await rename(file, join(dir, 'hard-link'));
    await symlink(target, file);
    assert.equal((await themeRequest()).status, 503);
    assert.equal((await themeRequest(save)).status, 503);
  }
  assert.equal(await readFile(target, 'utf8'), save.text);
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
