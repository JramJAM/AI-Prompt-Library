// SPDX-FileCopyrightText: 2026 JramJAM
// SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
(() => {
  'use strict';
  const palette = globalThis.JamPalette;
  const root = document.documentElement;
  const get = id => document.getElementById(id);
  const key = 'prompt-library.appearance.v2';
  const revisionKey = 'prompt-library.theme-revision';
  const dark = matchMedia('(prefers-color-scheme: dark)');
  const contrast = matchMedia('(forced-colors: active)');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const modes = ['light', 'dark'];
  const label = mode => mode === 'dark' ? 'Dark' : 'Light';
  const modeName = theme => label(theme.appearance);
  const fullName = theme => theme.name + ' (' + modeName(theme) + ')';
  let collection = { themes: [] };
  let revision, storageError, defaultsWarning, sessionOnly;
  let desktop, appliedTheme, nativeSource, toggle, options, status, refreshManager;
  const previews = new Set();
  let cards = [];
  const selected = () => preference?.startsWith('theme:') ? palette.find(collection, preference.slice(6)) : null;
  const partner = theme => theme && palette.partner(collection, theme);

  function readPreference() {
    try {
      const saved = localStorage.getItem(key);
      if (saved !== null) return saved === 'system' ? null : saved;
      // Never reinterpret an old custom ID as a new palette, even if its ID matches.
      const previous = localStorage.getItem('prompt-library.appearance');
      return modes.includes(previous) ? previous : null;
    } catch { return null; }
  }
  let preference = readPreference();

  async function request(next, expected = revision) {
    const options = { cache: 'no-store', signal: AbortSignal.timeout(30000) };
    if (next) {
      options.method = 'POST';
      options.headers = { 'Content-Type': 'application/json', 'X-Prompt-Library': '1' };
      options.body = JSON.stringify({ revision: expected, text: palette.stringify(next) });
    }
    const response = await fetch('/api/themes', options);
    if (!response.ok) throw Object.assign(new Error('Theme storage unavailable'), { status: response.status });
    const result = await response.json();
    if (result.text !== null && typeof result.text !== 'string') throw new Error('Unexpected theme data');
    return { document: result.text === null ? null : palette.parse(result.text), revision: result.revision };
  }

  async function defaults() {
    try {
      const response = await fetch('/assets/JAM%20Themes.json', { signal: AbortSignal.timeout(15000) });
      if (!response.ok) throw new Error();
      return palette.parse(new TextDecoder('utf-8', { fatal: true }).decode(await response.arrayBuffer()));
    } catch {
      defaultsWarning = 'Cannot load JAM Themes.json. Check the app’s assets folder.';
      return null;
    }
  }

  const bundled = defaults();
  async function loadThemes() {
    try {
      const [saved, catalog] = await Promise.all([request(), bundled]);
      revision = saved.revision;
      storageError = '';
      // The separate v2 path leaves the old profile untouched. Offered-ID
      // markers distinguish intentional removals from new bundled IDs.
      collection = catalog ? palette.upgrade(saved.document, catalog) : saved.document ?? { themes: [] };
    } catch {
      storageError = 'Cannot read saved color themes. Check color-themes.json and reopen the app.';
    }
    apply();
    refreshManager?.();
  }

  // Only the interface gets contrast fallbacks. The sample and files always
  // retain the colors the author chose.
  const surfaces = {
    primaryText: 'appBackground', secondaryText: 'surface', disabledText: 'surface',
    linkText: 'surface', linkHover: 'surface', focusIndicator: 'surface',
    navigationText: 'navigationBackground', navigationFocus: 'navigationBackground',
    inputText: 'inputBackground', placeholder: 'inputBackground', onPrimaryAction: 'primaryAction',
    onPrimaryHover: 'primaryHover', onPrimaryPressed: 'primaryPressed', onSecondaryAction: 'secondaryAction',
    selectedForeground: 'selectedBackground', successForeground: 'successBackground',
    errorForeground: 'errorBackground', informationForeground: 'informationBackground',
    warningForeground: 'warningBackground',
  };

  function luminance(hex) {
    const channels = hex.slice(1).match(/../g).map(pair => {
      const value = parseInt(pair, 16) / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    return channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722;
  }

  function setPalette(element, theme) {
    for (const role of palette.roles) {
      const name = '--scheme-' + role;
      if (!theme) { element.style.removeProperty(name); continue; }
      let color = palette.color(theme, role);
      if (element === root && surfaces[role]) {
        const background = luminance(palette.color(theme, surfaces[role])) + .05;
        const foreground = luminance(color) + .05;
        if (Math.max(background / foreground, foreground / background) < (/focus/i.test(role) ? 3 : 4.5)) {
          color = background >= .225 ? '#000000' : '#ffffff';
        }
      }
      element.style.setProperty(name, color);
    }
    if (theme) element.style.setProperty('--scrim-opacity', theme.scrimOpacity ?? .48);
    else element.style.removeProperty('--scrim-opacity');
  }

  function choose(value) {
    const changed = preference !== value;
    preference = value;
    try {
      localStorage.setItem(key, value ?? 'system');
      sessionOnly = false;
    } catch { sessionOnly = true; }
    if (!changed || !canFade()) return apply();
    stopFade();
    if (navigator.platform.startsWith('Win') && document.startViewTransition) {
      // Keep the new UI interactive while only the previous frame fades away.
      snapshot(document, () => {
        apply();
        window.dispatchEvent(new CustomEvent('appearance-fade', { detail: snapshot }));
      });
    } else {
      root.classList.add('appearance-transition');
      apply();
      fade = setTimeout(stopFade, 220);
    }
  }

  let fade;
  const snapshots = new Set();
  function snapshot(doc, update) {
    if (!doc.startViewTransition || doc.hidden || !canFade()) return update();
    const transition = doc.startViewTransition(update);
    snapshots.add(transition);
    transition.ready.catch(() => {}); // A second choice can skip the first frame.
    transition.finished.finally(() => snapshots.delete(transition));
  }
  function canFade() {
    return !document.hidden && !contrast.matches && !desktop?.contrast &&
      desktop?.animate !== false && !reducedMotion.matches;
  }
  function stopFade() {
    for (const transition of snapshots) transition.skipTransition();
    snapshots.clear();
    if (fade) {
      clearTimeout(fade);
      fade = null;
      root.classList.remove('appearance-transition');
    }
  }

  window.addEventListener('desktop-style', ({ detail }) => {
    desktop = detail;
    root.dataset.systemScheme = desktop.dark ? 'dark' : 'light';
    root.toggleAttribute('data-high-contrast', desktop.contrast);
    root.toggleAttribute('data-opaque', desktop.contrast);
    root.style.setProperty('--accent-source', desktop.contrast ? 'Highlight' : desktop.accent || 'Highlight');
    if (desktop.font) root.style.fontFamily = JSON.stringify(desktop.font) + ', system-ui, sans-serif';
    apply();
  });

  function apply() {
    if (!canFade()) stopFade();
    const highContrast = contrast.matches || desktop?.contrast;
    const active = selected();
    const manual = modes.includes(preference) ? preference : null;
    const theme = highContrast ? null : active;
    const mode = highContrast ? null : theme?.appearance ?? manual;
    if (appliedTheme !== theme) {
      appliedTheme = theme;
      setPalette(root, theme);
      if (theme) root.dataset.customTheme = theme.id;
      else delete root.dataset.customTheme;
    }
    if (mode) root.dataset.theme = mode;
    else delete root.dataset.theme;
    const source = mode ?? 'system';
    if (nativeSource !== source) {
      nativeSource = source;
      window.desktopAppearance?.setTheme(source);
    }
    if (!toggle) return;
    const current = mode ?? ((desktop?.dark ?? dark.matches) ? 'dark' : 'light');
    if (toggle.dataset.current !== current) previews.clear();
    toggle.dataset.current = current;
    toggle.dataset.target = highContrast ? 'system' : current === 'dark' ? 'light' : 'dark';
    const other = partner(active);
    const target = other ? fullName(other) : toggle.dataset.target + ' mode';
    toggle.title = highContrast ? 'Use system default' :
      'Click to switch to ' + target + '. Right-click or Shift-click to restore System Default.';
    toggle.setAttribute('aria-label', highContrast ? toggle.title : 'Switch to ' + target);

    if (get('themes-dialog').open) {
      renderCards(current);
      options.querySelector('.system-card input').checked = !manual && !active;
      for (const card of cards) card.input.checked = card.theme === active;
      get('theme-hint').textContent = highContrast ? 'High contrast is active. Your choice will apply when it ends.' :
        cards.some(card => card.other) ? 'Use the sun or moon to preview. Select a card to apply it.' :
        cards.length ? 'Choose a theme to apply it immediately.' : '';
    }
    const state = manual ? label(manual) + ' mode selected.' :
      active ? (other ? fullName(active) : active.name) + ' selected.' :
      preference ? 'Saved theme unavailable. Using System Default.' : 'System Default selected.';
    const message = [state, storageError, defaultsWarning, sessionOnly ? 'Saved for this session only.' : ''].filter(Boolean).join(' ');
    if (status.textContent !== message) status.textContent = message;
  }

  function renderCard(card) {
    const { element, input, button, theme, other } = card;
    input.value = theme.id;
    input.setAttribute('aria-label', theme.name + ', ' + modeName(theme));
    input.title = [fullName(theme), theme.description].filter(Boolean).join('\n');
    element.querySelector('strong').textContent = theme.name;
    element.querySelector('small').textContent = other ? '' : modeName(theme);
    element.querySelector('.theme-description').textContent = theme.description ?? '';
    const sample = element.querySelector('.theme-preview');
    setPalette(sample, theme);
    const chips = element.querySelector('.theme-swatches');
    chips.replaceChildren();
    palette.swatches(theme).forEach((color, i) => {
      sample.style.setProperty('--swatch-' + i, color);
      const chip = document.createElement('span');
      chip.style.backgroundColor = color;
      chips.append(chip);
    });
    button.hidden = !other;
    if (other) {
      button.title = 'Preview ' + fullName(other) + '. Select the card to apply it.';
      button.setAttribute('aria-label', button.title);
      button.replaceChildren(get('theme-toggle').querySelector('[data-icon=' +
        (theme.appearance === 'dark' ? 'moon' : 'sun') + ']').cloneNode(true), modeName(theme));
    }
  }

  let coverId = 0;
  function prepareAlbum(element) {
    const linux = navigator.platform.startsWith('Linux');
    element.querySelector(linux ? '.windows-album' : '.linux-album').remove();
    const cover = element.querySelector('.album-cover');
    if (linux) {
      for (const [attr, value] of Object.entries({ x: 75, y: 49, width: 103, height: 54 })) {
        cover.setAttribute(attr, value);
      }
    }
    // Each card needs independent SVG paint servers, including while previewing its partner.
    const panels = cover.querySelectorAll('rect');
    cover.querySelectorAll('linearGradient').forEach((gradient, index) => {
      gradient.id = 'album-gradient-' + ++coverId;
      panels[index].setAttribute('fill', 'url(#' + gradient.id + ')');
    });
  }

  function renderCards(mode) {
    const grid = get('theme-grid');
    const focused = document.activeElement;
    const previous = new Map(cards.map(card => [card.first, card]));
    const seen = new Set();
    cards = [];
    for (const first of collection.themes) {
      if (seen.has(first)) continue;
      const second = partner(first);
      if (second) seen.add(second);
      const alternate = second && (previews.has(second.id) || (!previews.has(first.id) && first.appearance !== mode));
      const theme = alternate ? second : first;
      const other = alternate ? first : second;
      let card = previous.get(first);
      if (!card) {
        const element = get('theme-card').content.firstElementChild.cloneNode(true);
        prepareAlbum(element);
        const button = element.querySelector('button');
        card = { first, element, input: element.querySelector('input'), button };
        button.addEventListener('click', () => {
          previews.delete(card.theme.id);
          previews.add(card.other.id);
          apply();
          button.focus({ preventScroll: true });
          element.scrollIntoView({ block: 'nearest' });
        });
      }
      if (theme !== card.theme || card.other !== other) {
        Object.assign(card, { theme, other });
        renderCard(card);
      }
      cards.push(card);
    }
    cards.sort((a, b) => a.theme.name.localeCompare(b.theme.name, undefined, { sensitivity: 'accent' }));
    if (cards.length !== grid.children.length || cards.some((card, i) => grid.children[i] !== card.element)) {
      grid.replaceChildren(...cards.map(card => card.element));
      if (grid.contains(focused)) focused.focus({ preventScroll: true });
    }
  }

  function filename(name, used) {
    const base = name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 100)
      .replace(/[\uD800-\uDBFF .]+$/, '') || 'Theme';
    const safe = /^(con(in\$|out\$)?|prn|aux|nul|com[\d¹²³]|lpt[\d¹²³]) *(\.|$)/i.test(base) ? '_' + base : base;
    let file = safe + '.json';
    for (let n = 2; used.has(file.toUpperCase()); n++) file = safe + ' (' + n + ').json';
    used.add(file.toUpperCase());
    return file;
  }

  async function exportThemes(groups) {
    const used = new Set();
    const data = palette.parse(palette.stringify(collection));
    for (const key of ['jamDefaultThemes', 'jamThemeLinks', 'jamThemeNames']) delete data[key];
    const files = groups.map(([themes, name]) => {
      data.themes = themes;
      return { file: filename(name, used), text: palette.stringify(data) };
    });
    const gtk = location.protocol === 'library:' && window.webkit?.messageHandlers?.saveThemes;
    if (gtk) return gtk.postMessage(JSON.stringify(files.length > 1 ? { files } : files[0]));
    if (files.length > 1 && window.desktopAppearance?.saveThemes) {
      return window.desktopAppearance.saveThemes(files);
    }
    for (const { file, text } of files) {
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      link.download = file;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    }
    return true;
  }

  function setupManager() {
    const manager = get('theme-manager');
    const files = get('theme-files');
    const add = get('add-themes');
    const remove = get('remove-themes');
    const list = get('installed-themes');
    const feedback = get('manager-status');
    const confirm = get('theme-confirm');
    const close = get('close-theme-manager');
    const together = get('export-themes');
    const separate = get('export-separate-themes');
    const all = get('export-all-themes');
    let busy = false;
    let pending = [];
    const checked = () => Array.from(list.querySelectorAll(':checked'), input => collection.themes[input.dataset.index]);

    function updateButtons() {
      const chosen = checked();
      const pair = chosen.length === 1 && partner(chosen[0]);
      const blocked = busy || pending.length > 0;
      list.inert = blocked;
      close.disabled = busy;
      add.disabled = blocked || !!storageError;
      remove.disabled = add.disabled || !chosen.length;
      together.disabled = blocked || !chosen.length;
      together.textContent = pair ? 'Export light and dark together…' : chosen.length > 1 ? 'Export selected…' : 'Export theme…';
      separate.hidden = !pair;
      separate.disabled = blocked;
      all.disabled = blocked;
      confirm.hidden = !pending.length;
      get('theme-actions').hidden = !!pending.length;
      get('confirm-theme-removal').disabled = get('cancel-theme-removal').disabled = busy;
    }

    function requestRemoval(items) {
      pending = items;
      const count = items.length;
      const what = count === 1 ? '“' + items[0].name + '” (' + modeName(items[0]) + ')' : count + ' themes';
      get('theme-confirm-text').textContent = 'Remove ' + what + ' from your color themes?' +
        (items.includes(selected()) ? ' This will restore System Default.' : '');
      feedback.textContent = '';
      updateButtons();
      get('cancel-theme-removal').focus();
    }

    function refresh(message) {
      pending = [];
      list.replaceChildren();
      const active = selected();
      collection.themes.forEach((theme, index) => {
        const row = document.createElement('div');
        const label = document.createElement('label');
        const check = document.createElement('input');
        check.type = 'checkbox';
        check.value = theme.id;
        check.dataset.index = index;
        const title = document.createElement('span');
        title.textContent = theme.name + (theme === active ? ' · Selected' : '');
        const detail = document.createElement('small');
        detail.textContent = modeName(theme) + ' · ' + theme.id;
        title.append(detail);
        label.append(check, title);
        const button = document.createElement('button');
        button.className = 'button';
        button.textContent = 'Remove…';
        button.disabled = !!storageError;
        button.setAttribute('aria-label', 'Remove ' + theme.name + ', ' + modeName(theme) + ' (' + theme.id + ')');
        button.addEventListener('click', () => requestRemoval([theme]));
        row.append(label, button);
        list.append(row);
      });
      feedback.textContent = storageError || message || (collection.themes.length ? '' : 'No themes added yet.');
      updateButtons();
    }

    async function save(next, message, expected = revision) {
      try {
        const result = await request(next, expected);
        const previous = selected();
        revision = result.revision;
        collection = result.document;
        if (previous && !selected()) choose(null);
        else apply();
        refresh(message);
        try { localStorage.setItem(revisionKey, revision); } catch { /* The file was saved. */ }
      } catch (error) {
        if (error.status === 409) {
          await loadThemes();
          feedback.textContent = 'Themes changed in another window. Check your selection and try again.';
        } else {
          feedback.textContent = 'Could not save themes. Check storage and the 16 MiB collection limit before trying again.';
        }
      }
    }

    async function run(task) {
      if (busy) return;
      busy = true;
      updateButtons();
      try { await task(); }
      finally {
        busy = false;
        pending = [];
        updateButtons();
      }
    }

    get('manage-themes').addEventListener('click', () => {
      refresh();
      manager.showModal();
      add.focus();
    });
    close.addEventListener('click', () => manager.close());
    manager.addEventListener('close', () => get('manage-themes').focus());
    add.addEventListener('click', () => files.click());
    files.addEventListener('change', () => {
      const selected = Array.from(files.files);
      files.value = '';
      if (!selected.length || add.disabled) return;
      run(async () => {
        feedback.textContent = 'Reading themes…';
        const initial = collection;
        const expected = revision;
        let next = initial;
        let total = 0;
        try {
          const decoder = new TextDecoder('utf-8', { fatal: true });
          for (const file of selected) {
            if (file.size > palette.maxBytes) throw new Error();
            const incoming = palette.parse(decoder.decode(await file.arrayBuffer()), true);
            total += incoming.themes.length;
            next = palette.merge(next, incoming);
          }
        } catch {
          feedback.textContent = 'Choose valid theme JSON files up to 16 MiB each. No themes were added.';
          return;
        }
        const added = next.themes.length - initial.themes.length;
        const skipped = total - added;
        if (!total) feedback.textContent = 'This collection has no themes.';
        else if (!added) feedback.textContent = 'These theme IDs are already in your collection.';
        else await save(next, 'Added ' + added + (added === 1 ? ' theme.' : ' themes.') +
          (skipped ? ' Skipped duplicate IDs (' + skipped + ').' : ''), expected);
      });
    });
    list.addEventListener('change', updateButtons);
    remove.addEventListener('click', () => requestRemoval(checked()));
    function cancel() {
      pending = [];
      updateButtons();
      add.focus();
    }
    manager.addEventListener('cancel', event => {
      if (busy || pending.length) event.preventDefault();
      if (!busy && pending.length) cancel();
    });
    get('cancel-theme-removal').addEventListener('click', cancel);
    get('confirm-theme-removal').addEventListener('click', async () => {
      const count = pending.length;
      const message = 'Removed ' + count + (count === 1 ? ' theme.' : ' themes.') +
        (pending.includes(selected()) ? ' System Default selected.' : '');
      await run(() => save(palette.remove(collection, pending.map(t => t.id)), message));
      add.focus();
    });

    function exportSelection(action) {
      const chosen = checked();
      const items = new Set(chosen);
      const groups = [];
      for (const theme of chosen) {
        if (!items.delete(theme)) continue;
        const other = partner(theme);
        if (other) items.delete(other);
        const pair = !other ? [theme] : theme.appearance === 'light' ? [theme, other] : [other, theme];
        if (action === separate) {
          const sharedName = theme.name === other?.name;
          for (const t of pair) groups.push([[t], sharedName ? t.name.slice(0, 94).replace(/[\uD800-\uDBFF]$/, '') + ' ' + modeName(t) : t.name]);
        } else groups.push([pair, theme.name]);
      }
      if (action === all) groups.splice(0, groups.length, [collection.themes, 'JAM Themes']);
      run(async () => {
        try {
          if (!await exportThemes(groups)) { feedback.textContent = 'Export canceled.'; return; }
          feedback.textContent = 'Export requested. Check the saved JSON ' + (groups.length > 1 ? 'files.' : 'file.');
        } catch {
          feedback.textContent = 'Could not export themes. Choose a new filename in a writable folder.';
        }
      });
    }
    for (const button of [all, together, separate]) button.addEventListener('click', () => exportSelection(button));
    return () => { if (manager.open && !busy) refresh('Themes changed in another window.'); };
  }

  apply();
  const ready = loadThemes();
  for (const query of [dark, contrast]) query.addEventListener('change', apply);
  reducedMotion.addEventListener('change', () => { if (!canFade()) stopFade(); });
  document.addEventListener('visibilitychange', () => document.hidden ? stopFade() : apply());
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === revisionKey || event.key === null) {
      try { if (event.storageArea !== localStorage) return; } catch { return; }
      preference = readPreference();
      sessionOnly = false;
      if (event.key !== key) loadThemes();
      else apply();
    }
  });
  document.addEventListener('DOMContentLoaded', async () => {
    const dialog = get('themes-dialog');
    const opener = get('themes-button');
    toggle = get('theme-toggle');
    options = get('theme-options');
    status = get('theme-status');
    refreshManager = setupManager();
    if (navigator.platform.startsWith('Win')) {
      options.querySelector('.system-card .theme-description').textContent = 'Follow Windows colors and appearance.';
    }
    dialog.addEventListener('close', () => opener.focus());
    opener.addEventListener('click', () => {
      previews.clear();
      dialog.showModal();
      apply();
      const active = options.querySelector(':checked') ?? options.querySelector('input');
      active.focus();
      active.closest('.theme-card').scrollIntoView({ block: 'nearest' });
    });
    get('close-themes').addEventListener('click', () => dialog.close());
    options.addEventListener('click', event => {
      const input = event.target;
      if (input.type !== 'radio') return;
      choose(input.closest('.system-card') ? null : 'theme:' + input.value);
    });
    options.addEventListener('keydown', event => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.target.type !== 'radio') return;
      const radios = Array.from(options.querySelectorAll('input'));
      const index = radios.indexOf(event.target);
      const columns = getComputedStyle(get('theme-grid')).gridTemplateColumns.split(' ').length;
      const last = radios.length - 1;
      const down = index === 0 ? 1 : Math.ceil(index / columns) < Math.ceil(last / columns) ?
        Math.min(index + columns, last) : index;
      const target = { Home: 0, End: last, ArrowUp: Math.max(0, index - columns), ArrowLeft: index - 1,
        ArrowDown: down, ArrowRight: index + 1, Enter: index }[event.key];
      if (!Number.isInteger(target)) return;
      event.preventDefault();
      const next = radios[target];
      if (!next) return;
      next.click();
      next.focus({ preventScroll: true });
      next.closest('.theme-card').scrollIntoView({ block: 'nearest' });
    });
    toggle.addEventListener('contextmenu', event => { event.preventDefault(); choose(null); });
    toggle.addEventListener('click', event => {
      const target = toggle.dataset.target;
      if (event.shiftKey || target === 'system') return choose(null);
      const other = partner(selected());
      choose(other ? 'theme:' + other.id : target);
    });
    await ready;
    opener.disabled = toggle.disabled = false;
    apply();
  });
})();
