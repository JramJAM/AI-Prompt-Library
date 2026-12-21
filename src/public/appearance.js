// SPDX-FileCopyrightText: 2026 JramJAM
// SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
// Apply the profile’s theme before first paint. No library data is involved.
(() => {
  'use strict';
  const root = document.documentElement;
  const key = 'prompt-library.appearance';
  const dark = matchMedia('(prefers-color-scheme: dark)');
  const contrast = matchMedia('(forced-colors: active)');
  const modes = ['light', 'dark'];
  const themesKey = 'prompt-library.themes';
  let themes = new Map();
  let savedThemes;
  let storageError;
  let appliedTheme;
  const roles = [
    'appBackground', 'navigationBackground', 'surface', 'alternateSurface', 'elevatedSurface',
    'primaryText', 'secondaryText', 'navigationText', 'disabledText', 'decorativeBorder',
    'controlBorder', 'selectedBorder', 'focusIndicator', 'navigationFocus',
    'primaryAction', 'onPrimaryAction', 'primaryHover', 'onPrimaryHover',
    'primaryPressed', 'onPrimaryPressed', 'secondaryAction', 'onSecondaryAction',
    'inputBackground', 'inputText', 'placeholder', 'inputBorder', 'selectedBackground',
    'selectedForeground', 'linkText', 'linkHover', 'modalScrim', 'graphicAccent',
    'successBackground', 'successForeground', 'warningBackground', 'warningForeground',
    'errorBackground', 'errorForeground', 'informationBackground', 'informationForeground',
  ];

  function validTheme(theme) {
    return theme?.schemaVersion === 2 && typeof theme.id === 'string' && theme.id.trim() === theme.id &&
      theme.id.length > 0 && !/[\x00-\x1f]/.test(theme.id) &&
      !['system', ...modes].includes(theme.id) && typeof theme.name === 'string' && theme.name.trim() &&
      modes.includes(theme.appearance) && theme.swatches && typeof theme.swatches === 'object' && !Array.isArray(theme.swatches) &&
      Object.keys(theme.swatches).length <= 128 &&
      Object.values(theme.swatches).every(value => typeof value === 'string' && /^#[\da-f]{6}$/i.test(value)) &&
      roles.every(role => typeof theme.roles?.[role] === 'string' && Object.hasOwn(theme.swatches, theme.roles[role])) &&
      Number.isFinite(theme.treatments?.scrimOpacity) && theme.treatments.scrimOpacity >= 0 &&
      theme.treatments.scrimOpacity <= 1;
  }

  function parseThemes(value) {
    const items = value?.schemaVersion === 2 && Array.isArray(value.themes) ? value.themes : [value];
    if (!items.length || !items.every(validTheme)) throw new Error('Invalid theme');
    return items;
  }

  function loadThemes() {
    try {
      savedThemes = localStorage.getItem(themesKey);
      const items = savedThemes === null ? [] : parseThemes(JSON.parse(savedThemes));
      themes = new Map(items.map(theme => [theme.id, theme]));
      storageError = '';
    } catch {
      storageError = 'Cannot read saved themes. Check local storage and reopen the app. Saved data was left untouched.';
    }
  }

  function setPalette(element, theme) {
    for (const role of roles) {
      const name = '--scheme-' + role;
      if (theme) element.style.setProperty(name, theme.swatches[theme.roles[role]]);
      else element.style.removeProperty(name);
    }
    if (theme) element.style.setProperty('--scrim-opacity', theme.treatments.scrimOpacity);
    else element.style.removeProperty('--scrim-opacity');
  }

  function readPreference() {
    try { return localStorage.getItem(key); } catch { return null; }
  }

  let preference = readPreference();
  let nativeSource;
  let toggle;
  let options;
  let status;
  let refreshManager;
  let sessionOnly = false;

  function choose(value) {
    preference = value === 'system' ? null : value;
    try {
      if (preference) localStorage.setItem(key, preference);
      else localStorage.removeItem(key);
      sessionOnly = false;
    } catch { sessionOnly = true; }
    apply();
  }

  let desktop;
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
    const highContrast = contrast.matches || desktop?.contrast;
    const selected = themes.get(preference);
    const manual = modes.includes(preference) ? preference : null;
    const theme = highContrast ? undefined : selected;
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
    const isDark = mode ? mode === 'dark' : desktop?.dark ?? dark.matches;
    toggle.dataset.current = isDark ? 'dark' : 'light';
    toggle.dataset.target = highContrast ? 'system' : isDark ? 'light' : 'dark';
    toggle.title = highContrast ? 'Use system default' : 'Switch to ' + toggle.dataset.target + ' mode';
    toggle.setAttribute('aria-label', toggle.title);

    // A pinned light/dark override is distinct from automatically following the system.
    for (const radio of options.querySelectorAll('input')) {
      radio.checked = !manual && radio.value === (selected?.id ?? 'system');
    }
    const state = highContrast ? 'System contrast colors are active.' :
      manual ? (isDark ? 'Dark' : 'Light') + ' mode override.' :
      selected ? selected.name + ' selected.' :
      preference ? 'Saved theme unavailable. Using System Default.' : 'System Default selected.';
    const message = [state, storageError, sessionOnly ? 'Saved for this session only.' : ''].filter(Boolean).join(' ');
    if (status.textContent !== message) status.textContent = message;
  }

  function addSwatches(container, theme) {
    for (const color of Object.values(theme.swatches)) {
      const swatch = document.createElement('span');
      swatch.style.backgroundColor = color;
      swatch.title = color;
      container.append(swatch);
    }
  }

  function renderCards() {
    const grid = document.getElementById('theme-grid');
    grid.replaceChildren();
    const template = document.getElementById('theme-card');
    if (navigator.platform.startsWith('Win')) {
      document.querySelector('.system-card .theme-description').textContent = 'Follow Windows colors and appearance.';
    }
    for (const theme of themes.values()) {
      const card = template.content.firstElementChild.cloneNode(true);
      card.querySelector('input').value = theme.id;
      setPalette(card.querySelector('.theme-preview'), theme);
      card.querySelector('strong').textContent = theme.name;
      card.querySelector('small').textContent = theme.appearance === 'dark' ? 'Dark' : 'Light';
      card.querySelector('.theme-description').textContent = typeof theme.description === 'string' ? theme.description : '';
      addSwatches(card.querySelector('.theme-swatches'), theme);
      grid.append(card);
    }
  }

  function setupManager() {
    const manager = document.getElementById('theme-manager');
    const files = document.getElementById('theme-files');
    const add = document.getElementById('add-themes');
    const remove = document.getElementById('remove-themes');
    const list = document.getElementById('installed-themes');
    const feedback = document.getElementById('manager-status');
    let importing = false;

    function updateButtons() {
      add.disabled = importing || !!storageError;
      remove.disabled = add.disabled || !list.querySelector(':checked');
    }

    function refresh(message) {
      list.replaceChildren();
      for (const theme of themes.values()) {
        const label = document.createElement('label');
        const check = document.createElement('input');
        check.type = 'checkbox';
        check.value = theme.id;
        const name = document.createElement('span');
        name.textContent = theme.name + ' · ' + theme.appearance + (theme.id === preference ? ' · Selected' : '');
        const colors = document.createElement('span');
        colors.className = 'theme-swatches';
        colors.setAttribute('aria-hidden', 'true');
        addSwatches(colors, theme);
        label.append(check, name, colors);
        list.append(label);
      }
      feedback.textContent = storageError || message || (themes.size ? 'Select themes to remove.' : 'No custom themes yet.');
      updateButtons();
    }

    function save(next, message) {
      try {
        if (localStorage.getItem(themesKey) !== savedThemes) {
          feedback.textContent = 'Themes changed in another window. Reopen the picker and try again.';
          return;
        }
        const data = next.size ? JSON.stringify({ schemaVersion: 2, themes: [...next.values()] }) : null;
        if (data) localStorage.setItem(themesKey, data);
        else localStorage.removeItem(themesKey);
        savedThemes = data;
      } catch {
        feedback.textContent = 'Could not save themes. Check available storage and try again. No changes were made.';
        return;
      }
      const removedActive = themes.has(preference) && !next.has(preference);
      themes = next;
      renderCards();
      if (removedActive) choose('system');
      else apply();
      refresh(message);
    }

    document.getElementById('manage-themes').addEventListener('click', () => {
      refresh();
      manager.showModal();
    });
    document.getElementById('close-theme-manager').addEventListener('click', () => manager.close());
    add.addEventListener('click', () => files.click());
    files.addEventListener('change', async () => {
      const selected = Array.from(files.files);
      files.value = '';
      if (!selected.length || importing) return;
      if (selected.reduce((size, file) => size + file.size, 0) > 4 * 1024 * 1024) {
        feedback.textContent = 'Choose up to 4 MB of theme files at a time.';
        return;
      }
      importing = true;
      updateButtons();
      feedback.textContent = 'Reading themes…';
      const incoming = [];
      try {
        const decoder = new TextDecoder('utf-8', { fatal: true });
        for (const file of selected) {
          incoming.push(...parseThemes(JSON.parse(decoder.decode(await file.arrayBuffer()))));
        }
      } catch {
        feedback.textContent = 'Choose valid schema 2 theme JSON files. No themes were added.';
        return;
      } finally {
        importing = false;
        updateButtons();
      }
      const next = new Map(themes);
      for (const theme of incoming) {
        if (!next.has(theme.id)) next.set(theme.id, theme);
      }
      const added = next.size - themes.size;
      const skipped = incoming.length - added;
      if (!added) feedback.textContent = 'These theme IDs are already in your collection.';
      else save(next, 'Added ' + added + (added === 1 ? ' theme.' : ' themes.') +
        (skipped ? ' Skipped duplicate IDs (' + skipped + ').' : ''));
    });
    list.addEventListener('change', updateButtons);
    remove.addEventListener('click', () => {
      const selected = Array.from(list.querySelectorAll(':checked'), input => input.value);
      const count = selected.length;
      const reset = selected.includes(preference) ? ' This will switch to System Default.' : '';
      if (!count || !window.confirm('Remove ' + count + (count === 1 ? ' theme' : ' themes') + ' from this profile?' + reset)) return;
      const next = new Map(themes);
      for (const id of selected) next.delete(id);
      save(next, 'Removed ' + count + (count === 1 ? ' theme.' : ' themes.'));
      add.focus();
    });
    return () => { if (manager.open) refresh('Themes changed in another window.'); };
  }

  loadThemes();
  apply();
  for (const query of [dark, contrast]) query.addEventListener('change', apply);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) apply(); });
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === themesKey || event.key === null) {
      try { if (event.storageArea !== localStorage) return; } catch { return; }
      preference = readPreference();
      sessionOnly = false;
      if (event.key !== key) {
        loadThemes();
        if (options) renderCards();
      }
      refreshManager?.();
      apply();
    }
  });
  document.addEventListener('DOMContentLoaded', () => {
    toggle = document.getElementById('theme-toggle');
    options = document.getElementById('theme-options');
    status = document.getElementById('theme-status');
    renderCards();
    refreshManager = setupManager();
    const dialog = document.getElementById('themes-dialog');
    const palette = document.getElementById('themes-button');
    dialog.addEventListener('close', () => {
      if (document.activeElement === document.body) palette.focus();
    });
    palette.addEventListener('click', () => {
      dialog.showModal();
      (options.querySelector(':checked') ?? options.querySelector('input')).focus();
    });
    document.getElementById('close-themes').addEventListener('click', () => dialog.close());
    options.addEventListener('change', event => choose(event.target.value));
    options.addEventListener('keydown', event => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const radios = Array.from(options.querySelectorAll('input'));
      const index = radios.indexOf(event.target);
      // System Default spans the full row. Follow the rendered grid at any zoom.
      const grid = document.getElementById('theme-grid');
      const columns = getComputedStyle(grid).gridTemplateColumns.split(' ').length;
      const target = { Home: 0, End: radios.length - 1, ArrowUp: index - columns, ArrowLeft: index - 1,
        ArrowDown: index === 0 ? 1 : index + columns, ArrowRight: index + 1 }[event.key];
      if (index < 0 || !Number.isInteger(target)) return;
      event.preventDefault();
      const next = radios[Math.min(radios.length - 1, Math.max(0, target))];
      next.focus({ preventScroll: true });
      next.click();
      next.closest('label').scrollIntoView({ block: 'nearest' });
    });
    // A temporary fallback already checks System Default. Explicitly choosing it
    // should still clear a saved ID if the catalog becomes available again.
    options.querySelector('[value="system"]').addEventListener('click', () => {
      if (preference && !modes.includes(preference) && !themes.has(preference)) choose('system');
    });
    toggle.addEventListener('click', async event => {
      const target = toggle.dataset.target;
      if (event.shiftKey || target === 'system') return choose('system');
      // Electron's media query follows an active app override, unlike the browser's.
      const before = preference;
      const systemDark = window.desktopAppearance && nativeSource !== 'system'
        ? await window.desktopAppearance.systemDark() : desktop?.dark ?? dark.matches;
      if (before === preference && target === toggle.dataset.target) {
        choose(target === (systemDark ? 'dark' : 'light') ? 'system' : target);
      }
    });
    apply();
  });
})();
