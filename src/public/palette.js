// SPDX-FileCopyrightText: 2026 JramJAM
// SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
// The picker, browser storage and private file store share the same file format.
(() => {
  'use strict';
  const maxBytes = 16 * 1024 * 1024;
  const source = 'https://github.com/JramJAM';
  const keys = ['s1', 's2', 's3', 's4', 's5'];
  const roles = Object.freeze([
    'appBackground', 'navigationBackground', 'surface', 'alternateSurface', 'elevatedSurface',
    'primaryText', 'secondaryText', 'navigationText', 'disabledText', 'decorativeBorder',
    'controlBorder', 'selectedBorder', 'focusIndicator', 'navigationFocus',
    'primaryAction', 'onPrimaryAction', 'primaryHover', 'onPrimaryHover',
    'primaryPressed', 'onPrimaryPressed', 'secondaryAction', 'onSecondaryAction',
    'inputBackground', 'inputText', 'placeholder', 'inputBorder', 'selectedBackground',
    'selectedForeground', 'linkText', 'linkHover', 'modalScrim', 'graphicAccent',
    'successBackground', 'successForeground', 'warningBackground', 'warningForeground',
    'errorBackground', 'errorForeground', 'informationBackground', 'informationForeground',
  ]);
  const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const nonblank = value => typeof value === 'string' && /\P{White_Space}/u.test(value);
  const id = value => nonblank(value) && !/^\p{White_Space}|\p{White_Space}$/u.test(value);
  const hex = value => typeof value === 'string' && /^#[a-fA-F0-9]{6}$/.test(value);
  // IDs are opaque. Ordinal matching does not expand e.g. ß into two letters.
  const fold = value => value?.replace(/[^\x00-\x7F]|[a-z]/gu, c => {
    const upper = c.toUpperCase();
    return upper.length === c.length && c !== 'ı' && c !== 'ſ' ? upper : c;
  });
  const requireValid = (valid, message = 'Invalid theme JSON.') => {
    if (!valid) throw new Error(message);
  };

  function checkSize(text) {
    requireValid(typeof text === 'string' && text.length <= maxBytes &&
      new TextEncoder().encode(text).length <= maxBytes, 'Choose a JSON file no larger than 16 MiB.');
  }

  // JSON.parse keeps only the last duplicate. Inspect property tokens, including
  // escaped names and extension data, before accepting its result.
  function checkKeys(text) {
    const stack = [];
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (c === '{' || c === '[') {
        requireValid(stack.length < 64);
        stack.push(new Set());
      } else if (c === '}' || c === ']') {
        stack.pop();
      } else if (c === '"') {
        const start = i;
        while (++i < text.length && text[i] !== '"') if (text[i] === '\\') i++;
        const end = i + 1;
        while (/\s/.test(text[i + 1])) i++;
        if (text[i + 1] !== ':') continue;
        const key = JSON.parse(text.slice(start, end));
        const seen = stack.at(-1);
        requireValid(seen && !seen.has(key), 'Duplicate JSON property.');
        seen.add(key);
      }
    }
  }

  // Keep source digits for numbers that cannot round-trip through a JS double,
  // including extensions and legacy opacity values which move between objects.
  const originals = new WeakMap();
  function remember(parent, key, raw) {
    if (!originals.has(parent)) originals.set(parent, new Map());
    originals.get(parent).set(key, raw);
  }
  function digits(parent, key) {
    const raw = originals.get(parent)?.get(key);
    return raw !== undefined && Number(raw) === parent[key] ? raw : String(parent[key]);
  }
  function decode(text) {
    return JSON.parse(text, function (key, value, context) {
      requireValid(!/\p{Surrogate}/u.test(key) &&
        (typeof value !== 'string' || !/\p{Surrogate}/u.test(value)));
      if (typeof value === 'number' && context?.source && context.source !== String(value)) {
        remember(this, key, context.source);
      }
      return value;
    });
  }
  function encode(data, indent) {
    return JSON.stringify(data, function (key, value) {
      if (typeof value !== 'number') return value;
      const raw = digits(this, key);
      if (raw !== String(value) && JSON.rawJSON) return JSON.rawJSON(raw);
      requireValid(Number.isFinite(value));
      return value;
    }, indent);
  }
  const copy = data => decode(encode(data));

  function checkVersion(item) {
    if (Object.hasOwn(item, 'schemaVersion')) {
      requireValid(item.schemaVersion === 2 && digits(item, 'schemaVersion') === '2', 'Unsupported schema version.');
    }
    delete item.schemaVersion;
    delete item.collectionVersion;
  }

  function checkOpacity(item) {
    if (!Object.hasOwn(item, 'scrimOpacity')) return;
    const value = item.scrimOpacity;
    requireValid(Number.isFinite(value) && value >= 0 && value <= 1);
    // Compare the decimal digits as well, so neither -1e-400 nor
    // 1.00000000000000001 can round into range or lose its sign.
    const [base, exp = '0'] = digits(item, 'scrimOpacity').split(/e/i);
    const [whole, fraction = ''] = base.split('.');
    const significant = (whole + fraction).replace(/^-?0*/, '');
    const places = significant.length + Number(exp) - fraction.length;
    requireValid(!significant || (!base.startsWith('-') && (places < 1 || (places === 1 && /^10*$/.test(significant)))));
    if (places === 0 && /^480*$/.test(significant)) delete item.scrimOpacity;
  }

  function normalizeTheme(theme) {
    requireValid(object(theme) && id(theme.id) && nonblank(theme.name) &&
      ['light', 'dark'].includes(theme.appearance) &&
      (!Object.hasOwn(theme, 'pairedThemeId') || id(theme.pairedThemeId)));
    checkVersion(theme);
    if (Object.hasOwn(theme, 'description')) {
      requireValid(typeof theme.description === 'string');
      if (theme.description === '') delete theme.description;
    }
    if (Object.hasOwn(theme, 'sourceOrder')) {
      requireValid(Number.isInteger(theme.sourceOrder) && theme.sourceOrder > 0 &&
        theme.sourceOrder <= 2147483647 && /^\d+$/.test(digits(theme, 'sourceOrder')));
      delete theme.sourceOrder;
    }
    requireValid(object(theme.swatches) && object(theme.roles) &&
      keys.every(k => hex(theme.swatches[k])) && roles.every(role => keys.includes(theme.roles[role])),
    'Each theme needs five colors and all 40 color roles.');
    const direct = Object.hasOwn(theme, 'scrimOpacity');
    checkOpacity(theme);
    if (Object.hasOwn(theme, 'treatments')) {
      const legacy = theme.treatments;
      requireValid(object(legacy));
      for (const state of ['hover', 'pressed', 'selected', 'focus', 'disabled']) {
        if (Object.hasOwn(legacy, state)) requireValid(nonblank(legacy[state]));
        delete legacy[state];
      }
      checkOpacity(legacy);
      if (!direct && Object.hasOwn(legacy, 'scrimOpacity')) {
        theme.scrimOpacity = legacy.scrimOpacity;
        remember(theme, 'scrimOpacity', digits(legacy, 'scrimOpacity'));
      }
      delete legacy.scrimOpacity;
      if (!Object.keys(legacy).length) delete theme.treatments;
    }
  }

  function normalize(collection) {
    requireValid(object(collection) && Array.isArray(collection.themes), 'Expected a themes array.');
    if (Object.hasOwn(collection, 'collectionVersion')) requireValid(nonblank(collection.collectionVersion));
    checkVersion(collection);
    delete collection.Source;
    const known = new Set();
    for (const theme of collection.themes) {
      normalizeTheme(theme);
      const key = fold(theme.id);
      requireValid(!known.has(key), 'Theme IDs must be unique within a file.');
      known.add(key);
    }
    return collection;
  }

  const color = (theme, role) => theme.swatches[theme.roles[role]];
  const swatches = theme => keys.map(key => theme.swatches[key]);

  function parse(text, allowSingle = false) {
    checkSize(text);
    text = text.replace(/^\uFEFF/, '');
    checkKeys(text);
    let data = decode(text);
    if (allowSingle && object(data) && !Object.hasOwn(data, 'themes') && Object.hasOwn(data, 'swatches')) {
      data = { themes: [data] };
    }
    return normalize(data);
  }
  function stringify(collection) {
    const data = normalize(copy(collection));
    data.Source = source;
    const text = encode(data, 2);
    checkSize(text);
    checkKeys(text);
    return text;
  }

  function find(collection, themeId) {
    if (typeof themeId !== 'string') return null;
    const key = fold(themeId);
    return collection.themes.find(theme => fold(theme.id) === key) ?? null;
  }
  function partner(collection, theme) {
    const other = find(collection, theme?.pairedThemeId);
    return other && other.appearance !== theme.appearance && fold(other.pairedThemeId) === fold(theme.id) ? other : null;
  }
  function merge(collection, incoming) {
    const next = normalize(copy(collection));
    const known = new Set(next.themes.map(t => fold(t.id)));
    for (const theme of normalize(copy(incoming)).themes) {
      if (!known.has(fold(theme.id))) next.themes.push(theme);
    }
    return next;
  }
  function remove(collection, ids) {
    const next = normalize(copy(collection));
    const removed = new Set(ids.map(fold));
    next.themes = next.themes.filter(t => !removed.has(fold(t.id)));
    return next;
  }

  // The historical boolean marker covered eight pairs, identified by light ID.
  const originalsOffered = new Set([
    '421d13b7-38d0-4e08-b97b-f294af775769', 'a7e0b427-a8d4-4789-b13d-6c8d03b95538',
    'a78d259f-5bd6-4ca9-82b3-183eef0a9a59', '50b3d83d-70a6-4294-8146-8dc857085077',
    '1b20d85d-8dc3-43f0-b81d-f991de8fb5fa', 'cccd55e3-ff66-431a-b4fc-3b2db445fba2',
    '7da8a904-a1a1-4498-a356-f21a5690cf60', '1b429d03-6650-4ae0-bd10-5139b67e1ce8',
  ].map(fold));
  function upgrade(collection, defaults) {
    const next = normalize(copy(collection ?? { themes: [] }));
    const bundled = new Map(normalize(copy(defaults)).themes.map(t => [fold(t.id), t]));
    const installed = new Set(next.themes.map(t => fold(t.id)));
    const seen = new Map();
    if (Array.isArray(next.jamDefaultThemes)) {
      for (const value of next.jamDefaultThemes) {
        if (typeof value === 'string' && !seen.has(fold(value))) seen.set(fold(value), value);
      }
    } else if (Object.hasOwn(next, 'jamDefaultThemes')) {
      const cleared = ![...installed].some(key => bundled.has(key));
      for (const [key, theme] of bundled) {
        const pair = fold(theme.pairedThemeId);
        if (cleared || originalsOffered.has(key) || originalsOffered.has(pair) || installed.has(pair)) {
          seen.set(key, theme.id);
        }
      }
    }
    for (const [key, theme] of bundled) {
      if (seen.has(key)) continue;
      seen.set(key, theme.id);
      if (!installed.has(key)) next.themes.push(theme);
    }
    next.jamDefaultThemes = [...seen.keys()].sort().map(key => seen.get(key));
    if (!Object.hasOwn(next, 'jamThemeNames')) {
      for (const theme of next.themes) {
        const original = bundled.get(fold(theme.id));
        if (!original) continue;
        if (!Object.hasOwn(next, 'jamThemeLinks') && !theme.pairedThemeId && original.pairedThemeId) {
          theme.pairedThemeId = original.pairedThemeId;
        }
        const suffix = original.appearance === 'dark' ? ' Dark' : ' Light';
        if (theme.name === original.name + suffix) theme.name = original.name;
      }
      next.jamThemeLinks = next.jamThemeNames = true;
    }
    return next;
  }

  globalThis.JamPalette = Object.freeze({
    parse, stringify, upgrade, merge, remove, partner, find, roles, color, swatches, maxBytes,
  });
})();
