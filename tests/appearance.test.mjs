// SPDX-FileCopyrightText: 2026 JramJAM
// SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
import assert from 'node:assert/strict';
import '../src/public/palette.js';
import { catalog } from './themes.mjs';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { runInNewContext } from 'node:vm';

const source = name => readFile(new URL('../src/' + name, import.meta.url), 'utf8');
const appearance = await source('public/appearance.js');

function luminance(color) {
  assert.match(color, /^#[0-9a-f]{6}$/i);
  const [r, g, b] = color.slice(1).match(/../g).map(hex => {
    const value = parseInt(hex, 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

test('catalog text and keyboard indicators contrast with their matching surfaces', () => {
  assert.ok(catalog.themes.length);
  for (const theme of catalog.themes) {
    const light = role => luminance(theme.swatches[theme.roles[role]]);
    const check = (background, foreground, minimum = 4.5) => {
      const [a, b] = [light(background), light(foreground)].sort((x, y) => x - y);
      const ratio = (b + 0.05) / (a + 0.05);
      assert.ok(ratio >= minimum, [theme.name, background, foreground, ratio.toFixed(2)].join(' / '));
    };
    for (const surface of ['appBackground', 'surface', 'alternateSurface', 'elevatedSurface']) {
      for (const text of ['primaryText', 'secondaryText', 'linkText']) check(surface, text);
      check(surface, 'focusIndicator', 3);
      check(surface, 'controlBorder', 3);
    }
    check('navigationBackground', 'navigationText');
    check('navigationBackground', 'navigationFocus', 3);
    check('inputBackground', 'inputText');
    check('inputBackground', 'placeholder');
    check('inputBackground', 'inputBorder', 3);
    for (const state of ['selected', 'success', 'error']) check(state + 'Background', state + 'Foreground');
    for (const action of ['PrimaryAction', 'PrimaryHover', 'PrimaryPressed', 'SecondaryAction']) {
      check(action[0].toLowerCase() + action.slice(1), 'on' + action);
    }
  }
});

// Exercise the pre-paint code without a desktop profile or a live browser.
async function start(preference, response = catalog) {
  const root = {
    dataset: {},
    style: { setProperty(key, value) { this[key] = value; }, removeProperty(key) { delete this[key]; } },
    toggleAttribute(key, value) { this[key] = value; },
  };
  const contrast = { matches: false, addEventListener(_name, listener) { this.notify = listener; } };
  let nativeMode, updateDesktop;
  runInNewContext(appearance, {
    JamPalette: globalThis.JamPalette, AbortSignal,
    localStorage: { getItem: key => key === 'prompt-library.appearance.v3' && preference ?
      (['light', 'dark'].includes(preference) ? preference : 'theme:' + preference) : null },
    fetch: async path => ({ ok: path === '/api/themes',
      json: async () => ({ defaults: { revision: '1', text: response && JSON.stringify(response) },
        personal: { revision: null, text: null } }) }),
    matchMedia: query => query.includes('forced-colors') ? contrast : { addEventListener() {} },
    document: { documentElement: root, addEventListener() {} },
    window: {
      desktopAppearance: { setTheme: mode => { nativeMode = mode; } },
      addEventListener(name, handler) { if (name === 'desktop-style') updateDesktop = handler; },
    },
  });
  await setImmediate();
  return {
    root,
    setDesktop(detail) { updateDesktop({ detail }); },
    current: () => [nativeMode, root.dataset.theme, root.dataset.customTheme],
    setContrast(enabled) { contrast.matches = enabled; contrast.notify(); },
  };
}

test('Linux desktop updates font, accent and scheme live, suspending saved overrides during high contrast', async () => {
  const custom = catalog.themes.find(theme => theme.appearance === 'dark');
  for (const preference of [null, 'light', 'dark', custom.id]) {
    const app = await start(preference);
    const saved = app.current();
    app.setDesktop({ dark: false, contrast: false, accent: 'rgb(20,80,160)', font: 'Example Sans' });
    assert.equal(app.root.dataset.systemScheme, 'light');
    assert.equal(app.root.style['--accent-source'], 'rgb(20,80,160)');
    assert.match(app.root.style.fontFamily, /Example Sans/);
    assert.deepEqual(app.current(), saved);
    app.setDesktop({ dark: true, contrast: true, accent: 'rgb(20,80,160)' });
    assert.equal(app.root.dataset.systemScheme, 'dark');
    assert.equal(app.root.style['--accent-source'], 'Highlight');
    assert.equal(app.root['data-high-contrast'], true);
    assert.equal(app.root['data-opaque'], true);
    assert.deepEqual(app.current(), ['system', undefined, undefined]);
    app.setDesktop({ dark: true, contrast: false, accent: 'rgb(160,80,20)' });
    assert.equal(app.root['data-high-contrast'], false);
    assert.equal(app.root['data-opaque'], false);
    assert.equal(app.root.style['--accent-source'], 'rgb(160,80,20)');
    assert.deepEqual(app.current(), saved);
  }
});

test('an added catalog theme is selectable without a code change', async () => {
  const added = { ...catalog.themes[0], id: 'test-added-theme', name: 'Added theme' };
  const app = await start(added.id, { ...catalog, themes: [...catalog.themes, added] });
  assert.deepEqual(app.current(), [added.appearance, added.appearance, added.id]);
});

test('missing or invalid themes fall back to system without rewriting the preference', async () => {
  const theme = catalog.themes[0];
  for (const response of [null, { ...catalog, themes: [] },
    { ...catalog, themes: [{ ...theme, swatches: {} }] }]) {
    const app = await start(theme.id, response);
    assert.deepEqual(app.current(), ['system', undefined, undefined]);
  }
});

test('forced colors temporarily suspend manual and custom modes in the page and desktop frame', async () => {
  const dark = catalog.themes.find(theme => theme.appearance === 'dark');
  for (const preference of ['light', 'dark', dark.id]) {
    const app = await start(preference);
    const mode = preference === dark.id ? 'dark' : preference;
    const expected = [mode, mode, preference === dark.id ? dark.id : undefined];
    assert.deepEqual(app.current(), expected);
    app.setContrast(true);
    assert.deepEqual(app.current(), ['system', undefined, undefined]);
    app.setContrast(false);
    assert.deepEqual(app.current(), expected);
  }
});

test('desktop preload updates accent and reduced transparency live, removing invalid accents', async () => {
  const state = new Map();
  const root = {
    style: { setProperty: (key, value) => state.set(key, value), removeProperty: key => state.delete(key) },
    toggleAttribute: (key, value) => state.set(key, value),
  };
  let update;
  const ipcRenderer = { on: (event, handler) => { if (event === 'windows-appearance') update = handler; } };
  runInNewContext(await source('desktop/appearance.cjs'), {
    document: { documentElement: root },
    require: () => ({ contextBridge: { exposeInMainWorld() {} }, ipcRenderer }),
  });
  update(null, { accent: '005599ff', opaque: true });
  assert.equal(state.get('--windows-accent'), '#005599');
  assert.equal(state.get('data-opaque'), true);
  update(null, { accent: 'invalid', opaque: false });
  assert.equal(state.has('--windows-accent'), false);
  assert.equal(state.get('data-opaque'), false);
});
