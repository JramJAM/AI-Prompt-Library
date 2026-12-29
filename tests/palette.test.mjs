// SPDX-FileCopyrightText: 2026 JramJAM
// SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import '../src/public/palette.js';
import { catalog } from './themes.mjs';

const p = globalThis.JamPalette;
const defaults = p.parse(await readFile(new URL('../src/public/assets/JAM Themes.json.in', import.meta.url), 'utf8'));
const sample = () => structuredClone(catalog.themes[0]);
const read = data => p.parse(JSON.stringify(data));
const reopen = data => p.parse(p.stringify(data));
const source = 'https://github.com/JramJAM';

test('fresh picker offers every default once, in file order, with reciprocal links and 40 valid roles', () => {
  const installed = p.upgrade(null, defaults);
  assert.deepEqual(installed.themes, defaults.themes);
  assert.equal(installed.jamDefaultThemes.length, 26);
  assert.equal(p.roles.length, 40);
  const families = new Set();
  for (const theme of installed.themes) {
    const other = p.partner(installed, theme);
    assert.equal(other.name, theme.name);
    assert.notEqual(other.appearance, theme.appearance);
    assert.equal(p.partner(installed, other), theme);
    for (const role of p.roles) assert.equal(p.color(theme, role), theme.swatches[theme.roles[role]]);
    assert.equal(p.swatches(theme).length, 5);
    families.add(theme.name);
  }
  assert.deepEqual([...families], ['Strawberry', 'Apple', 'Orange', 'Pineapple', 'Chocolate', 'Vanilla',
    'Grape', 'Blueberry', 'Passion Fruit', 'Kiwi', 'Dragonfruit', 'Banana', 'Sky']);
  assert.deepEqual(p.upgrade(reopen(installed), defaults), installed);
});

test('normalization handles legacy fields, zero and direct dimming, preserving unrelated extensions and input', () => {
  const first = sample();
  Object.assign(first, { sourceOrder: 42, collectionVersion: 'old', description: '', scrimOpacity: 0,
    treatments: { scrimOpacity: 0.6, hover: 'fill', pressed: 'outline', disabled: 'stroke', selected: 'bold',
      focus: 'line', extension: { Source: 'metadata', schemaVersion: 7, selected: 1 } } });
  const second = { ...sample(), id: 'light', description: '   ', treatments: { scrimOpacity: 0.48 } };
  const data = { schemaVersion: 2, collectionVersion: '2.0', source: 'lowercase', Source: 'old',
    author: { collectionVersion: 'keep' }, themes: [first, second, { ...sample(), id: 'System' }] };
  const input = structuredClone(data);
  const text = p.stringify(data);
  const saved = JSON.parse(text);
  assert.deepEqual(data, input);
  assert.equal(saved.Source, source);
  assert.equal(saved.source, 'lowercase');
  assert.deepEqual(saved.author, data.author);
  for (const item of [saved, ...saved.themes]) {
    for (const key of ['schemaVersion', 'collectionVersion', 'sourceOrder']) assert.ok(!Object.hasOwn(item, key));
  }
  const [a, b, c] = saved.themes;
  assert.ok(!Object.hasOwn(a, 'description'));
  assert.deepEqual(a.treatments, { extension: first.treatments.extension });
  assert.equal(a.scrimOpacity, 0);
  assert.equal(b.description, '   ');
  assert.ok(!Object.hasOwn(b, 'scrimOpacity'));
  assert.ok(!Object.hasOwn(b, 'treatments'));
  assert.equal(c.scrimOpacity, 0.5);
  assert.deepEqual(p.parse('\uFEFF' + text), read(data));
  assert.equal(p.stringify(p.parse(text)), text);
  assert.deepEqual(JSON.parse(p.stringify({ themes: [] })), { Source: source, themes: [] });
});

test('standalone imports, separate exports and re-import restore only mutual, opposite-mode links', () => {
  const light = { ...sample(), id: 'Test', pairedThemeId: 'OTHER' };
  const dark = { ...sample(), appearance: 'dark', id: 'Other', pairedThemeId: 'test', name: 'Separate name' };
  const file = JSON.stringify(light);
  assert.throws(() => p.parse(file));
  const first = p.parse(file, true);
  assert.equal(p.partner(first, first.themes[0]), null);
  assert.equal(reopen(first).themes[0].pairedThemeId, 'OTHER');
  const linked = p.merge(reopen(first), reopen({ themes: [dark] }));
  assert.equal(p.partner(linked, linked.themes[0]), linked.themes[1]);
  assert.equal(p.partner(linked, linked.themes[1]), linked.themes[0]);
  assert.equal(p.find(linked, 'other'), linked.themes[1]);
  assert.equal(p.find(linked, 'unknown'), null);
  const survivor = p.remove(linked, ['OTHer']);
  assert.deepEqual(survivor, first);
  assert.deepEqual(reopen(linked), linked);
  for (const change of [{ appearance: 'light' }, { pairedThemeId: 'missing' }]) {
    const broken = read({ themes: [light, { ...dark, ...change }] });
    for (const theme of broken.themes) assert.equal(p.partner(broken, theme), null);
  }
});

test('manager import skips case-insensitive conflicts without adopting foreign collection metadata', () => {
  const before = read({ owner: 'local', themes: [{ ...sample(), name: 'Edited', id: 'Test-blue' }] });
  const incoming = read({ ...catalog, owner: 'other', jamDefaultThemes: true });
  const result = p.merge(before, incoming);
  assert.equal(result.owner, 'local');
  assert.equal(result.jamDefaultThemes, undefined);
  assert.deepEqual(result.themes, [before.themes[0], ...incoming.themes.slice(1)]);
  assert.deepEqual(p.merge(reopen(result), incoming), result);
  result.themes[0].name = 'Changed';
  result.themes[1].metadata.Source = 'Changed';
  assert.equal(before.themes[0].name, 'Edited');
  assert.equal(incoming.themes[1].metadata.Source, 'Synthetic sample');
});

test('upgrades preserve edited IDs, removed defaults, prior unlinks and cleared libraries', () => {
  const [light, dark, apple] = defaults.themes;
  const copy = { ...light, id: light.id.toUpperCase(), name: 'Personal copy' };
  delete copy.pairedThemeId;
  const prior = read({ themes: [sample(), copy, { ...apple, name: 'Apple Light' }], owner: 'local' });
  const installed = p.upgrade(prior, defaults);
  assert.equal(installed.owner, 'local');
  assert.equal(installed.themes.length, 27);
  assert.equal(installed.themes[1].name, copy.name);
  assert.equal(installed.themes[1].id, copy.id);
  assert.equal(installed.themes[2].name, 'Apple');
  assert.equal(p.partner(installed, installed.themes[1]).id, dark.id);
  assert.equal(prior.themes[1].pairedThemeId, undefined);
  delete installed.themes[1].pairedThemeId;
  const kiwi = defaults.themes.filter(t => t.name === 'Kiwi').map(t => t.id);
  const removed = p.remove(installed, [dark.id, ...kiwi]);
  assert.deepEqual(p.upgrade(reopen(removed), defaults), removed);
  const restored = p.merge(removed, defaults);
  assert.equal(restored.themes.length, 27);
  assert.equal(p.partner(restored, restored.themes[1]), null);
  const empty = p.remove(installed, installed.themes.map(t => t.id));
  assert.deepEqual(p.upgrade(reopen(empty), defaults), empty);
  const newer = p.upgrade(empty, { themes: [...defaults.themes, { ...sample(), id: 'future' }] });
  assert.deepEqual(newer.themes.map(t => t.id), ['future']);
});

test('historical boolean marks the eight original pairs while preserving removals and partial newer pairs', () => {
  const old = { jamDefaultThemes: true, themes: [] };
  assert.equal(p.upgrade(old, defaults).themes.length, 0);
  old.themes.push(defaults.themes[0], defaults.themes.find(t => t.name === 'Kiwi'));
  const next = p.upgrade(old, defaults);
  assert.equal(next.themes.length, 10);
  assert.equal(next.themes.filter(t => t.name === 'Kiwi').length, 1);
  assert.equal(next.themes.filter(t => t.name === 'Strawberry').length, 1);
  assert.ok(!next.themes.some(t => t.name === 'Sky'));
});

test('rejects malformed documents, duplicate properties, invalid metadata, depth and UTF-8 size violations', () => {
  for (const text of ['null', '[]', '{"themes":null}', '{"themes":[],"th\\u0065mes":[]}',
    '{"themes":[],"extra":{"key":"value","key":null}}', '{"themes":[],"bad":"\\ud800"}',
    '{"themes":[],"\\udc00":"bad"}', '{"themes":[],"schemaVersion":2.0}', '{"themes":[],"schemaVersion":"2"}',
    '{"themes":[],"collectionVersion":"  "}', '{"themes":[],"schemaVersion":null}',
    '{"themes":[],"meta":' + '['.repeat(64) + ']'.repeat(64) + '}',
    '{"themes":[],"notes":"' + 'é'.repeat(p.maxBytes / 2) + '"}']) assert.throws(() => p.parse(text));
  const safe = '{"themes":[],"__proto__":{"ok":1},"other":"{\\"themes\\":[]}"}';
  assert.deepEqual(reopen(p.parse(safe)), JSON.parse(safe));
});

test('one invalid record rejects the whole file, including unsupported legacy field shapes', () => {
  const theme = sample();
  for (const change of [
    { id: ' ' }, { id: ' invalid' }, { id: 'also-invalid ' }, { id: 'EXAMPLE' }, { name: false }, { name: '\n' },
    { appearance: 'Dark' }, { description: null }, { pairedThemeId: ' partner' }, { pairedThemeId: '' },
    { schemaVersion: 3 }, { schemaVersion: null }, { sourceOrder: 0 }, { sourceOrder: 2147483648 },
    { treatments: null }, { treatments: { selected: '' } }, { treatments: { hover: false } },
    { scrimOpacity: 0.1, treatments: { scrimOpacity: 1.1 } }, { scrimOpacity: null }, { scrimOpacity: '-0.1' },
    { swatches: { ...theme.swatches, s5: '#zzzzzz' } }, { roles: { ...theme.roles, primaryText: 's6' } },
    { roles: { ...theme.roles, informationForeground: undefined } },
  ]) {
    const invalid = { themes: [{ ...theme, id: 'example' }, { ...theme, ...change }] };
    assert.throws(() => read(invalid));
    assert.throws(() => p.stringify(invalid));
  }
});

test('preserves exact opacity and extension numbers on either side of floating-point boundaries', () => {
  const raw = value => JSON.stringify({ themes: [sample()] }).replace('0.5', value);
  for (const value of ['1.00000000000000001', '-1e-400', '-0.01']) assert.throws(() => p.parse(raw(value)));
  for (const value of ['0.99999999999999999999', '1.0', '10e-1', '1e-400', '-0', '0.4800000000000000123456']) {
    const text = p.stringify(p.parse(raw(value)));
    assert.ok(text.includes('"scrimOpacity": ' + value));
  }
  const huge = '{"themes":[],"metadata":[900719925474099300001]}';
  assert.ok(p.stringify(p.parse(huge)).includes('900719925474099300001'));
});
