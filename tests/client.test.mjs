// SPDX-FileCopyrightText: 2026 JramJAM
// SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
import assert from 'node:assert/strict';
import test from 'node:test';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isolate } from './backend-fixture.mjs';
import { fitWindow, readWindowState, writeWindowState } from '../src/desktop/window-state.mjs';
import { newLibrary } from '../src/library.mjs';
import { createRecovery } from '../src/public/drafts.js';
import { requestLibrary } from '../src/public/requests.js';
import { compareLines, editExactText, formatComparisonLine, lineCount } from '../src/public/text.js';

test('window location follows the current work area, including smaller and negative-coordinate displays', () => {
  const primary = { workArea: { x: 0, y: 40, width: 940, height: 580 } };
  const secondary = { workArea: { x: -1920, y: 0, width: 1920, height: 1000 } };
  const screen = { getPrimaryDisplay: () => primary, getDisplayMatching: state => state.x < 0 ? secondary : primary };
  assert.deepEqual(fitWindow(undefined, screen), primary.workArea);
  const state = { x: -1800, y: 30, width: 960, height: 750, maximized: false };
  assert.deepEqual(fitWindow(state, screen), { x: -1800, y: 30, width: 960, height: 750 });
  screen.getDisplayMatching = () => primary;
  assert.deepEqual(fitWindow(state, screen), primary.workArea);
  assert.deepEqual(fitWindow({ ...state, x: Infinity }, screen), primary.workArea);
});

test('damaged window state is kept, valid bounds round-trip and invalid saves preserve the last good file', async () => {
  const { dir, cleanup } = await isolate('JAM window ');
  try {
    const file = join(dir, 'window-state.json');
    assert.equal(await readWindowState(file), undefined);
    await writeFile(file, 'broken');
    assert.equal(await readWindowState(file), undefined);
    const state = { x: 140, y: 20, width: 840, height: 460, maximized: true };
    await writeWindowState(file, state);
    await assert.rejects(writeWindowState(file, { ...state, width: -1 }));
    assert.deepEqual(await readWindowState(file), state);
    const files = await readdir(dir);
    assert.equal(files.length, 2);
    assert.equal(await readFile(join(dir, files.find(name => name.endsWith('.bak'))), 'utf8'), 'broken');
  } finally { await cleanup(); }
});

test('unreadable drafts are preserved, other edits recover, and concurrent drafts stay separate', () => {
  const errors = [];
  const storage = { getItem(key) { return this[key]; }, setItem(key, data) { this[key] = data; }, removeItem(key) { delete this[key]; } };
  const recovery = createRecovery(message => errors.push(message), () => storage);
  storage.setItem('ai-prompt-edit:bad', '{');
  storage.setItem('ai-prompt-edit:invalid', JSON.stringify({ kind: 'story', value: { action: 'deleteStory' }, time: 1 }));
  recovery.save('story', { action: 'addStep', storyId: 'sample', text: 'One' });
  const [entry] = recovery.entries();
  assert.equal(entry.value.text, 'One');
  assert.ok(errors.length);
  const other = createRecovery(() => {}, () => storage);
  other.resume('story', entry);
  recovery.save('story', { action: 'addStep', storyId: 'sample', text: 'Two' });
  other.save('story', { action: 'addStep', storyId: 'sample', text: 'Three' });
  assert.deepEqual(recovery.entries().map(e => e.value.text).sort(), ['Three', 'Two']);
  recovery.clear('story');
  assert.equal(other.entries()[0].value.text, 'Three');
  assert.equal(storage.getItem('ai-prompt-edit:bad'), '{');
  storage.setItem = () => { throw new Error('quota'); };
  recovery.save('story', {});
  assert.match(errors.at(-1), /full/);
});

test('invalid responses and lost writes never silently become successful or get replayed', async t => {
  const library = newLibrary();
  let response;
  const fetch = t.mock.method(globalThis, 'fetch', async () => response);
  response = Response.json({ unchanged: true });
  assert.deepEqual(await requestLibrary({ revision: 0 }), { unchanged: true });
  response = Response.json({ unchanged: true });
  await assert.rejects(requestLibrary(), /Unexpected/);
  response = Response.json({ library: { ...library, prompts: null } });
  await assert.rejects(requestLibrary({ command: {} }), /Unexpected/);
  response = Response.json({ library }, { status: 409 });
  assert.equal((await requestLibrary({ command: {} })).conflict, true);
  response = Response.json({ error: 'Check the file.' }, { status: 422 });
  await assert.rejects(requestLibrary(), /Check the file/);
  response = undefined;
  await assert.rejects(requestLibrary({ command: {} }), /could not be confirmed/);
  assert.equal(fetch.mock.callCount(), 6);
});

test('comparison whitespace shows every space, tab and line ending, including empty rows', () => {
  assert.equal(formatComparisonLine(' a \t\r\n\r\n\n\r', true), '·a·→␍␊␍␊␊␍');
  for (const ending of ['\r\n', '\r', '\n', '']) {
    assert.equal(formatComparisonLine(' a \t' + ending, false), ' a \t');
  }
  for (const visible of [true, false]) {
    assert.equal(formatComparisonLine(undefined, visible), '');
    assert.equal(formatComparisonLine('', visible), '');
  }
});

test('editing, pasting and comparing preserve exact line endings', () => {
  assert.equal(lineCount('a\r\nb\rc\n'), 4);
  assert.equal(editExactText('a\r\nb', 'a\nnew\nb', { start: 2, end: 2 }, 'new\r\n'), 'a\r\nnew\r\nb');
  assert.deepEqual(compareLines('a\r\nb', 'a\nb'), [['a\r\n', 'a\n'], ['b', 'b']]);
});
