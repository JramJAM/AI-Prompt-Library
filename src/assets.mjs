// SPDX-FileCopyrightText: 2026 JramJAM
// SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
import { existsSync } from 'node:fs';
import { access } from 'node:fs/promises';

const catalog = 'assets/JAM Themes.json';

// Builders copy the read-only template verbatim under its distribution name.
export function assetURL(name) {
  const file = new URL(`./public/${name}`, import.meta.url);
  if (name === catalog && existsSync(new URL(file.href + '.in'))) return new URL(file.href + '.in');
  return file;
}

// Only these application resources are available through either origin.
export const assets = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']],
  ['/icon.svg', ['icon.svg', 'image/svg+xml; charset=utf-8']],
  ['/assets/JAM%20Themes.json', [catalog, 'application/json; charset=utf-8']],
  ...['appearance', 'app', 'context-menu', 'drafts', 'icons', 'license', 'palette', 'requests', 'sidebar-window', 'text'].map(
    name => [`/${name}.js`, [`${name}.js`, 'text/javascript; charset=utf-8']]),
]);

// A missing icon or catalog must not prevent use of the system appearance.
export function checkAssets() {
  return Promise.all(Array.from(assets.values())
    .filter(([name]) => /\.(js|css|html)$/.test(name))
    .map(([name]) => access(assetURL(name))));
}
