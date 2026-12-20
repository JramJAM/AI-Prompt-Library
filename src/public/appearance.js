// Start loading the local catalog before first paint. No library data is involved.
(() => {
  'use strict';
  const root = document.documentElement;
  const key = 'prompt-library.appearance';
  const dark = matchMedia('(prefers-color-scheme: dark)');
  const contrast = matchMedia('(forced-colors: active)');
  const modes = ['light', 'dark'];
  const themes = new Map();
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
    return theme?.schemaVersion === 2 && typeof theme.id === 'string' && theme.id.trim() &&
      !['system', ...modes].includes(theme.id) && typeof theme.name === 'string' && theme.name.trim() &&
      modes.includes(theme.appearance) && theme.swatches && typeof theme.swatches === 'object' && !Array.isArray(theme.swatches) &&
      Object.values(theme.swatches).every(value => typeof value === 'string' && /^#[\da-f]{6}$/i.test(value)) &&
      roles.every(role => typeof theme.roles?.[role] === 'string' && Object.hasOwn(theme.swatches, theme.roles[role])) &&
      Number.isFinite(theme.treatments?.scrimOpacity) && theme.treatments.scrimOpacity >= 0 &&
      theme.treatments.scrimOpacity <= 1;
  }

  async function loadThemes() {
    try {
      const response = await fetch('/modern-color-schemes.json', {
        cache: 'no-store', signal: AbortSignal.timeout?.(10000),
      });
      if (!response.ok) return;
      const catalog = await response.json();
      if (catalog?.schemaVersion !== 2 || !Array.isArray(catalog.themes)) return;
      for (const theme of catalog.themes) {
        if (validTheme(theme) && !themes.has(theme.id)) themes.set(theme.id, theme);
      }
    } catch { /* The system and manual modes also work without the catalog. */ }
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
  let loaded = false;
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
    if (root.dataset.customTheme !== theme?.id) {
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
      preference && loaded ? 'Saved theme unavailable. Using System Default.' : 'System Default selected.';
    const availability = !loaded ? 'Loading themes…' : !themes.size ? 'Custom themes unavailable.' : '';
    const message = [state, availability, sessionOnly ? 'Saved for this session only.' : ''].filter(Boolean).join(' ');
    if (status.textContent !== message) status.textContent = message;
  }

  function addCards() {
    const grid = document.getElementById('theme-grid');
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
      const swatches = card.querySelector('.theme-swatches');
      for (const color of Object.values(theme.swatches)) {
        const swatch = document.createElement('span');
        swatch.style.backgroundColor = color;
        swatch.title = color;
        swatches.append(swatch);
      }
      grid.append(card);
    }
  }

  loadThemes().then(() => {
    loaded = true;
    if (options) addCards();
    apply();
  });
  apply();
  for (const query of [dark, contrast]) query.addEventListener('change', apply);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) apply(); });
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) {
      try { if (event.storageArea !== localStorage) return; } catch { return; }
      preference = readPreference();
      sessionOnly = false;
      apply();
    }
  });
  document.addEventListener('DOMContentLoaded', () => {
    toggle = document.getElementById('theme-toggle');
    options = document.getElementById('theme-options');
    status = document.getElementById('theme-status');
    if (loaded) addCards();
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
