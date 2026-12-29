// SPDX-FileCopyrightText: 2026 JramJAM
// SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync,
  realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { assets } from '../src/assets.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const archive = process.env.PROMPT_LIBRARY_ELECTRON_ARCHIVE;
const launcher = 'JAM Prompt Library.exe';
const server = 'JAM Prompt Library Server.bat';
const restore = 'app/tools/Restore-Desktop.ps1';
const build = 'tools/Build-Portable.ps1';

function source(name) {
  if (name === 'app/public/assets/JAM Themes.json') return join(root, 'src/public/assets/JAM Themes.json.in');
  if (name === 'Start JAM Prompt Library.cmd') return join(root, 'JAM Prompt Library Server.cmd');
  return join(root, name.replace(/^app\/tools\//, 'tools/').replace(/^app\//, 'src/'));
}

const originals = ['app/' + server, 'README.md', 'LICENSE', 'app/ThirdParty.md', 'Start JAM Prompt Library.cmd', 'app/Start JAM Prompt Library.ps1',
  'app/server.mjs', 'app/http-server.mjs', 'app/server-control.mjs', 'app/assets.mjs', 'app/library.mjs', 'app/store.mjs', 'app/storage-worker.mjs',
  'app/desktop/package.json', 'app/desktop/appearance.cjs', 'app/desktop/main.mjs', 'app/desktop/window-state.mjs',
  ...Array.from(assets.values(), ([name]) => 'app/public/' + name)];
const manual = readFileSync(join(root, 'README.md'), 'utf8');
const images = Array.from(manual.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g), match => match[1]);

test('both packages use the unmodified Theme Builder catalog and shared palette reader', () => {
  assert.deepEqual(assets.get('/assets/JAM%20Themes.json'), ['assets/JAM Themes.json', 'application/json; charset=utf-8']);
  assert.equal(assets.get('/palette.js')?.[0], 'palette.js');
  const catalog = readFileSync(source('app/public/assets/JAM Themes.json'));
  assert.equal(createHash('sha256').update(catalog).digest('hex'),
    'df238752347d2ee49eba945cb3367971075f4983d7bc2478371c96f78cb1cc0f');
  const { themes } = JSON.parse(catalog);
  assert.equal(themes.length, 26);
  assert.equal(themes.filter(theme => theme.appearance === 'light').length, 13);
  for (const theme of themes) {
    const partner = themes.find(item => item.id === theme.pairedThemeId);
    assert.equal(partner.pairedThemeId, theme.id);
    assert.notEqual(partner.appearance, theme.appearance);
  }
});

test('Windows ZIP manifest covers the shared assets, desktop and browser entry points', () => {
  const script = readFileSync(join(root, build), 'utf8');
  const files = script.match(/\$files\s*=\s*@\(([^)]+)\)/)?.[1];
  assert.ok(files);
  assert.deepEqual(Array.from(files.matchAll(/'([^']+)'/g), match => match[1]).sort(), [...originals].sort());
  assert.ok(images.length);
  for (const name of images) assert.match(name, /^docs\/screenshots\/[a-zA-Z0-9_-]+\.(png|jpg|webp)$/);
  for (const name of [...originals, ...images]) assert.ok(existsSync(source(name)), name);
  const desktop = JSON.parse(readFileSync(source('app/desktop/package.json'), 'utf8'));
  assert.equal(desktop.productName, 'JAM Prompt Library');
  assert.equal(launcher, desktop.productName + '.exe');
  assert.ok(originals.includes('app/desktop/' + desktop.main));
});

test('renamed Windows shortcuts still select the original development profile', () => {
  const offline = readFileSync(join(root, 'JAM Prompt Library Offline.cmd'), 'utf8');
  const command = readFileSync(join(root, 'JAM Prompt Library Server.cmd'), 'utf8');
  assert.ok(offline.includes('"%~dp0JAM Prompt Library Server.cmd" -Desktop'));
  assert.ok(command.includes(String.raw`%LOCALAPPDATA%\JAM AI Prompt Library\Development`));
  assert.ok(command.includes(String.raw`%~dp0dist\windows\JAM Prompt Library\JAM Prompt Library.exe`));
});

function isolated(run) {
  const base = realpathSync(tmpdir());
  const dir = mkdtempSync(join(base, 'JAM démo '));
  const env = { ...process.env, PROMPT_LIBRARY_DATA: join(dir, 'synthetic') };
  delete env.PSModulePath;
  const invoke = (...args) => execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', ...args], {
    cwd: dir, timeout: 180_000, encoding: 'utf8', stdio: 'pipe', env,
  });
  try {
    run(dir, invoke);
  } finally {
    const path = realpathSync(dir);
    assert.equal(dirname(path), base);
    assert.match(basename(path), /^JAM démo \w{6}$/);
    rmSync(path, { recursive: true, force: true, maxRetries: 3 });
    assert.equal(existsSync(path), false);
  }
}

test('desktop setup rejects a damaged download and cleans up', { skip: process.platform !== 'win32' }, () => {
  isolated((dir, invoke) => {
    mkdirSync(join(dir, 'app/tools'), { recursive: true });
    mkdirSync(join(dir, 'app/desktop'));
    copyFileSync(source(restore), join(dir, restore));
    writeFileSync(join(dir, 'bad.zip'), 'damaged');
    assert.throws(() => invoke('-File', restore, '-ElectronArchive', 'bad.zip'),
      error => error.stderr.includes('checksum mismatch'));
    assert.deepEqual(readdirSync(join(dir, 'app/desktop')), []);
    assert.equal(existsSync(join(dir, launcher)), false);
  });
});

const offline = { skip: process.platform !== 'win32' || !archive ? 'Needs Windows and PROMPT_LIBRARY_ELECTRON_ARCHIVE' : false };
test('clean setup, repeat setup, damaged runtime and preservation of the installed launcher', offline, () => {
  isolated((dir, invoke) => {
    for (const name of [restore, 'app/desktop/Launcher.cs']) {
      mkdirSync(dirname(join(dir, name)), { recursive: true });
      copyFileSync(source(name), join(dir, name));
    }
    invoke('-File', restore, '-ElectronArchive', resolve(archive));
    invoke('-File', restore);
    const original = readFileSync(join(dir, launcher));
    assert.equal(original.toString('ascii', 0, 2), 'MZ');
    assert.equal(readFileSync(join(dir, 'app/desktop/icon.ico')).readUInt16LE(4), 4);
    writeFileSync(join(dir, 'app/desktop/runtime/LICENSE'), 'damaged');
    assert.throws(() => invoke('-File', restore), error => error.stderr.includes('Incomplete or different'));
    assert.deepEqual(readFileSync(join(dir, launcher)), original);
    assert.equal(readdirSync(join(dir, 'app/desktop')).some(name => name.startsWith('.restore-')), false);
  });
});

test('portable preview extracts only application files, licensed runtime and linked pictures', offline, () => {
  isolated((dir, invoke) => {
    const args = ['-File', join(root, build), '-WorkingTree', '-OutputDirectory', dir, '-ElectronArchive', resolve(archive)];
    invoke(...args);
    const files = readdirSync(dir);
    assert.equal(files.length, 1);
    assert.match(files[0], /^JAM Prompt Library-\d{8}\.zip$/);
    assert.throws(() => invoke(...args), error => error.stderr.includes('already exists'));
    invoke('-Command', "Expand-Archive -LiteralPath (Get-ChildItem -File *.zip).FullName -DestinationPath 'extracted'");
    const extracted = join(dir, 'extracted');
    const product = 'JAM Prompt Library';
    assert.deepEqual(readdirSync(extracted), [product]);
    assert.deepEqual(readdirSync(join(extracted, product)).sort(), [server, launcher, 'app']);
    const app = join(extracted, product, 'app');
    assert.ok(images.length);
    const expected = new Set(['desktop/icon.ico']);
    for (const file of [...originals, ...images]) {
      const rel = file.replace(/^app\//, '');
      if (rel === server) {
        assert.deepEqual(readFileSync(join(extracted, product, server)), readFileSync(source(file)));
        continue;
      }
      expected.add(rel);
      assert.deepEqual(readFileSync(join(app, rel)), readFileSync(source(file)));
    }
    for (const name of ['electron.exe', 'ffmpeg.dll', 'LICENSE', 'LICENSES.chromium.html', 'resources/default_app.asar']) {
      assert.ok(existsSync(join(app, 'desktop/runtime', name)));
    }
    const installed = readdirSync(app, { recursive: true, withFileTypes: true })
      .filter(file => file.isFile())
      .map(file => join(file.parentPath, file.name).slice(app.length + 1).replaceAll('\\', '/'))
      .filter(name => !name.startsWith('desktop/runtime/'));
    assert.deepEqual(new Set(installed), expected);
  });
});
