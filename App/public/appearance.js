// Apply a saved mode before the first paint. Otherwise follow the system.
(() => {
  'use strict';
  const root = document.documentElement;
  const key = 'prompt-library.appearance';
  const dark = matchMedia('(prefers-color-scheme: dark)');
  const contrast = matchMedia('(forced-colors: active)');
  let preference = null;
  let nativeSource;
  let toggle;

  function readPreference() {
    try {
      const saved = localStorage.getItem(key);
      if (saved === 'light' || saved === 'dark') return saved;
      if (saved !== null) localStorage.removeItem(key);
    } catch { /* Storage can be unavailable in a restricted browser profile. */ }
    return null;
  }

  function apply() {
    const mode = contrast.matches ? null : preference;
    if (mode) root.dataset.theme = mode;
    else delete root.dataset.theme;

    const source = mode ?? 'system';
    if (nativeSource !== source) {
      nativeSource = source;
      window.desktopAppearance?.setTheme(source);
    }
    if (!toggle) return;
    const isDark = mode ? mode === 'dark' : dark.matches;
    toggle.setAttribute('aria-pressed', String(isDark));
    toggle.disabled = contrast.matches;
    toggle.title = contrast.matches ? 'Windows contrast colors are active' :
      'Switch to ' + (isDark ? 'light' : 'dark') + ' mode' +
      (mode ? '. Shift-click to follow the system.' : ' (following the system)');
  }

  preference = readPreference();
  apply();
  for (const query of [dark, contrast]) query.addEventListener('change', apply);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) apply(); });
  window.addEventListener('storage', event => {
    if (event.storageArea === localStorage && (event.key === key || event.key === null)) {
      preference = readPreference();
      apply();
    }
  });
  document.addEventListener('DOMContentLoaded', () => {
    toggle = document.getElementById('theme-toggle');
    toggle.addEventListener('click', event => {
      const next = toggle.getAttribute('aria-pressed') === 'true' ? 'light' : 'dark';
      preference = event.shiftKey ? null : next;
      try {
        if (preference) localStorage.setItem(key, preference);
        else localStorage.removeItem(key);
      } catch { /* Keep the choice for this session. */ }
      apply();
    });
    apply();
  });
})();
