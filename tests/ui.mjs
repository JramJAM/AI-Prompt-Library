// SPDX-FileCopyrightText: 2026 JramJAM
// SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
// Run with Playwright in a fresh profile against a private server.
import assert from 'node:assert/strict';
import { catalog, themeFile, pairedCatalog as bundled } from './themes.mjs';
import { checkLicense, checkMainWindow } from './license.mjs';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, rename, access, mkdir, writeFile, readdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { copyApp, isolate } from './backend-fixture.mjs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const { chromium, _electron } = createRequire(import.meta.url)('playwright');
const root = resolve(import.meta.dirname, '..');
const app = join(root, 'src');
const originalBundle = JSON.stringify(bundled);
const pairCount = bundled.themes.length / 2;
const managerIds = themes => [...themes].sort((a, b) =>
  a.name.localeCompare(b.name) || b.appearance.localeCompare(a.appearance)).map(t => t.id);
const installed = [...bundled.themes, ...catalog.themes];
const executablePath = join(root, 'dist/windows/JAM Prompt Library/app/desktop/runtime/electron.exe');
const images = join(root, 'docs', 'screenshots', 'review');
const capture = process.argv.includes('--screenshots');
const windows = process.platform === 'win32';
const errors = [];

// On a busy Windows desktop the debugger can take over 15 seconds to detach.
// A detached server may also keep Playwright's transport open after Electron exits.
function desktopExit(client) {
  return once(client.process(), 'exit', { signal: AbortSignal.timeout(45000) });
}

async function answer(page, browser, accept) {
  if (browser) page.once('dialog', dialog => accept ? dialog.accept() : dialog.dismiss());
  else {
    // Electron delegates confirm() to the OS, outside browser automation.
    await page.evaluate(value => { window.confirm = () => value; }, accept);
  }
}

async function openPicker(page) {
  await page.click('#themes-button');
  await page.waitForSelector('#themes-dialog[open]');
}

async function checkThemeExports(page) {
  async function download(selector, count = 1) {
    const files = [];
    const pending = page.waitForEvent('download', item => files.push(item) === count);
    await page.click(selector);
    await pending;
    return Promise.all(files.map(async item => {
      const text = await readFile(await item.path(), 'utf8');
      await page.evaluate(raw => JamPalette.parse(raw), text); // Reject duplicate keys before JSON.parse.
      const collection = JSON.parse(text);
      assert.equal(collection.Source, 'https://github.com/JramJAM');
      for (const key of ['schemaVersion', 'collectionVersion', 'jamDefaultThemes', 'jamThemeLinks', 'jamThemeNames']) {
        assert.ok(!Object.hasOwn(collection, key), key);
      }
      return collection;
    }));
  }
  const select = id => page.locator('#installed-themes input[value="' + id + '"]');
  const [light, dark] = bundled.themes;
  await select(dark.id).check();
  const [linked] = await download('#export-themes');
  assert.deepEqual(linked.themes, [light, dark]);
  const separate = await download('#export-separate-themes', 2);
  for (const variant of [light, dark]) {
    assert.deepEqual(separate.find(file => file.themes[0].id === variant.id)?.themes, [variant]);
  }
  await select(dark.id).uncheck();
  const [custom] = catalog.themes;
  await select(custom.id).check();
  const [single] = await download('#export-themes');
  const { schemaVersion, treatments, ...rest } = custom;
  assert.deepEqual(single.themes, [{ ...rest, scrimOpacity: treatments.scrimOpacity }]);
  await select(custom.id).uncheck();
  const [all] = await download('#export-all-themes');
  assert.deepEqual(all.themes.map(theme => theme.id), installed.map(theme => theme.id));
  assert.deepEqual(all.themes.find(theme => theme.id === custom.id), single.themes[0]);
  await page.setInputFiles('#theme-files', themeFile(all));
  await page.waitForSelector('#manager-status:has-text("already in your collection")');
}

async function checkDesktopSplit(page, client) {
  const folder = await mkdtemp(join(tmpdir(), 'jam-split-'));
  try {
    await client.evaluate(({ dialog }, folder) => {
      globalThis.chooser = dialog.showOpenDialog;
      globalThis.requests = [];
      dialog.showOpenDialog = async (_, options) => {
        globalThis.requests.push(options.properties);
        return { canceled: false, filePaths: [folder] };
      };
    }, folder);
    const box = page.locator('#installed-themes input[value="' + bundled.themes[0].id + '"]');
    await box.check();
    const split = () => page.click('#export-separate-themes');
    await split();
    await page.waitForSelector('#manager-status:has-text("Export requested")');
    assert.deepEqual(await client.evaluate(() => globalThis.requests), [['openDirectory']]);
    assert.deepEqual((await readdir(folder)).sort(), ['Strawberry Dark.json', 'Strawberry Light.json']);
    for (const [i, mode] of ['Light', 'Dark'].entries()) {
      const raw = await readFile(join(folder, 'Strawberry ' + mode + '.json'), 'utf8');
      await page.evaluate(raw => JamPalette.parse(raw), raw);
      const file = JSON.parse(raw);
      assert.equal(file.Source, 'https://github.com/JramJAM');
      assert.deepEqual(file.themes, [bundled.themes[i]]);
    }
    await split();
    await page.waitForSelector('#manager-status:has-text("Could not export")');
    await box.uncheck();
  } finally {
    await client.evaluate(({ dialog }) => {
      dialog.showOpenDialog = globalThis.chooser;
      delete globalThis.chooser;
      delete globalThis.requests;
    });
    await rm(folder, { recursive: true, force: true });
  }
}

async function checkFade(page) {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const timing = await page.evaluate(async windows => {
    const button = document.querySelector('#theme-toggle');
    if (!windows) {
      button.click();
      const style = getComputedStyle(document.body);
      return [style.transitionDuration.split(',')[0], style.transitionTimingFunction.split(',')[0]];
    }
    let transition;
    const start = document.startViewTransition.bind(document);
    document.startViewTransition = update => transition = start(update);
    try {
      button.click();
      await transition.ready;
      const fade = document.getAnimations().find(a => a.animationName === 'previous-appearance');
      const duration = fade.effect.getTiming().duration;
      const easing = fade.effect.getKeyframes()[0].easing;
      await transition.finished;
      return [duration, easing];
    } finally { delete document.startViewTransition; }
  }, windows);
  assert.deepEqual(timing, windows ? [200, 'cubic-bezier(0.333333, 0.666667, 0.666667, 1)'] : ['0.2s', 'ease-out']);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.waitForFunction(() => !document.documentElement.classList.contains('appearance-transition'));
}

async function exercise(page, browser, client) {
  assert.equal(await page.title(), 'JAM Prompt Library');
  if (!browser) assert.equal(await client.evaluate(({ app }) => app.getName()), 'JAM Prompt Library');
  const get = selector => page.locator(selector);
  const click = selector => get(selector).first().click();
  const action = name => click('[data-action="' + name + '"]');
  const submit = () => click('#form-dialog [type=submit]');
  async function checkHeaderMenus(mode, content, command) {
    const menu = get('.context-menu');
    for (const selector of ['.topbar', '.brand', '#prompt-mode', '#mode-switch', '#search', '#prompt-zoom',
      '#themes-button', '#theme-toggle', '#server-toggle', '#documents', '.document-title', '#new-document']) {
      await page.evaluate(() => {
        window.headerMenuCanceled = false;
        window.addEventListener('contextmenu', event => { window.headerMenuCanceled = event.defaultPrevented; }, { once: true });
      });
      const position = ['.topbar', '#documents'].includes(selector) ? { x: 2, y: 12 } : undefined;
      await get(selector).first().click({ button: 'right', position });
      assert.ok(await page.evaluate(() => window.headerMenuCanceled), selector);
      assert.equal(await menu.isVisible(), false, selector);
    }
    await get(mode).press('Shift+F10');
    assert.equal(await menu.isVisible(), false);
    assert.equal(await get(mode).getAttribute('aria-pressed'), 'true');
    await get(content).first().click({ button: 'right' });
    await menu.getByRole('menuitem', { name: command, exact: true }).waitFor();
    await page.keyboard.press('Escape');
  }
  const wait = selector => get(selector).first().waitFor();
  const showTree = async () => {
    if (await get('[data-action=show-tree]').isVisible()) await action('show-tree');
    await wait('#prompt-list [data-kind=all]');
  };
  const navigate = async kind => {
    if (kind === 'trash') await click('#library-more');
    else if (kind === 'pinned') await click('#filters-toggle');
    else await showTree();
    await click('[data-kind=' + kind + ']');
    await wait('[data-action=show-tree]');
  };
  const dock = async child => {
    await child.click('#library-more');
    await Promise.all([child.waitForEvent('close'), child.click('#sidebar-popout')]);
  };
  const popOut = async () => {
    await click('#library-more');
    const button = get('#library-actions #sidebar-popout');
    assert.equal(await button.getAttribute('aria-label'), 'Pop out sidebar');
    await wait('#library-actions #sidebar-position');
    const width = (await get('.collection').boundingBox()).width;
    const before = (await get('#detail').boundingBox()).width;
    const [child] = await Promise.all([page.context().waitForEvent('page', { timeout: 9000 }), button.press('Enter')]);
    child.setDefaultTimeout(9000);
    child.on('pageerror', error => errors.push(error.message));
    await child.waitForSelector('.collection #library-more');
    assert.equal(await child.getAttribute('#sidebar-popout', 'aria-label'), 'Dock sidebar');
    assert.equal(await get('.collection').count(), 0);
    assert.ok((await get('#detail').boundingBox()).width >= before + width - 1);
    return child;
  };
  const checkWidth = async label => {
    const overflow = await page.evaluate(() =>
      [...document.querySelectorAll('html, .topbar, #workspace, .collection, #detail, .prompt-text, dialog[open], #theme-grid')]
        .filter(el => el.clientWidth && el.scrollWidth > el.clientWidth + 1)
        .map(el => el.id || el.className || el.tagName));
    assert.deepEqual(overflow, [], 'Horizontal overflow at ' + label + ': ' + overflow.join(', '));
  };
  const shot = async name => {
    if (!capture || !browser) return;
    await mkdir(images, { recursive: true });
    await get('#notification').waitFor({ state: 'hidden' });
    await page.mouse.move(1, 1);
    await page.screenshot({ path: join(images, (windows ? '' : 'linux-browser-') + name + '.png') });
  };
  page.setDefaultTimeout(9000);
  page.on('pageerror', error => errors.push(error.message));
  await wait('.document-title');
  assert.equal(await get('.collection').isVisible(), false);
  await click('#library-toggle');
  await wait('.prompt-card');
  await checkMainWindow(page, browser);
  await checkHeaderMenus('#prompt-mode', '.prompt-card', 'Open prompt');
  const folderButton = id => get('.folder-row[data-drop="' + id + '"] [data-kind=folder]');
  const work = folderButton('work');
  const daily = folderButton('daily-tools');
  const personal = folderButton('personal');
  assert.equal(await get('#sidebar-toggle').isVisible(), false);
  assert.equal(await get('#prompt-list [data-kind=all] .nav-count').innerText(), '6');
  assert.equal(await get('#prompt-list [data-kind=favorite] .nav-count').innerText(), '2');
  assert.equal(await work.locator('.nav-count').innerText(), '4');
  assert.equal(await daily.locator('.nav-count').innerText(), '2');
  assert.equal(await personal.getAttribute('aria-expanded'), 'false');
  assert.equal(await get('.prompt-card').count(), 4);
  const selected = get('.prompt-card[aria-current=true]');
  assert.equal(await selected.getAttribute('title'), 'Thoughtful editor');
  assert.equal((await selected.innerText()).trim(), 'Thoughtful editor');
  await personal.click();
  assert.equal(await get('.prompt-card').count(), 6);
  await daily.press('ArrowLeft');
  assert.equal(await daily.getAttribute('aria-expanded'), 'false');
  assert.equal(await personal.getAttribute('aria-expanded'), 'true');
  assert.equal(await get('.prompt-card[data-id=thoughtful-editor]').count(), 0);
  await page.keyboard.press('ArrowRight');
  assert.equal(await daily.getAttribute('aria-expanded'), 'true');
  await page.keyboard.press('ArrowDown');
  await wait('.prompt-card:focus');
  await page.keyboard.press('ArrowUp');
  assert.ok(await daily.evaluate(button => button === document.activeElement));
  await personal.click();
  await navigate('favorite');
  assert.deepEqual((await get('.card-title').allTextContents()).sort(), ['Code review partner', 'Thoughtful editor']);
  await showTree();
  assert.equal(await personal.getAttribute('aria-expanded'), 'false');
  await get('#search').fill('Brainstorm from constraints');
  await wait('.prompt-card[data-id=brainstorm]');
  await click('#clear-search');
  assert.equal(await personal.getAttribute('aria-expanded'), 'false');
  assert.equal(await selected.getAttribute('data-id'), 'thoughtful-editor');
  await click('#library-more');
  await action('collapse-all');
  assert.equal(await get('.prompt-card').count(), 0);
  await click('#library-more');
  await action('show-selected');
  assert.equal(await daily.getAttribute('aria-expanded'), 'true');
  assert.equal(await personal.getAttribute('aria-expanded'), 'false');
  await click('#library-more');
  await action('expand-all');
  assert.equal(await get('.prompt-card').count(), 6);
  await personal.click();
  await click('.folder-row[data-drop=work] .row-action');
  await page.getByRole('menuitem', { name: 'View folder prompts' }).click();
  assert.equal(await get('.prompt-card').count(), 2);
  await click('#include-subfolders');
  assert.equal(await get('.prompt-card').count(), 4);
  await showTree();
  await wait('#workspace.sidebars-right');
  assert.equal(await get('html').getAttribute('data-theme'), null);
  // Keep the actual system clipboard unchanged.
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: async text => { window.copied = text; } },
  }));
  await page.emulateMedia({ colorScheme: capture && browser ? 'dark' : 'light' });
  await click('.prompt-card[data-id="research-brief"]');
  assert.equal(await get('.prompt-text mark').textContent(), '{{topic}}');
  const original = await get('.prompt-text').textContent();
  const zoom = page.getByRole('combobox', { name: 'Prompt text zoom' });
  const fontSize = selector => get(selector).first().evaluate(el => parseFloat(getComputedStyle(el).fontSize));
  const sizes = () => Promise.all(['.prompt-text', '.reader .detail-title', '.card-title', '#prompt-mode'].map(fontSize));
  const [body, title, card, mode] = await sizes();
  assert.equal(await zoom.inputValue(), '100%');
  // Measure the original scale in the same viewport, including fractional display scaling.
  const originalSizes = await get('#detail').evaluate(detail => {
    const scale = detail.style.getPropertyValue('--prompt-zoom');
    detail.style.setProperty('--prompt-zoom', '1');
    const fonts = ['.prompt-text', '.reader .detail-title'].map(selector =>
      parseFloat(getComputedStyle(detail.querySelector(selector)).fontSize));
    detail.style.setProperty('--prompt-zoom', scale);
    return fonts;
  });
  assert.ok(Math.abs(body - 0.7 * originalSizes[0]) < 0.01);
  assert.ok(Math.abs(title - 0.7 * originalSizes[1]) < 0.01);
  for (const scale of [0.5, 0.7, 2, 1]) {
    await zoom.selectOption(scale * 100 + '%');
    const [scaledBody, scaledTitle, ...unchanged] = await sizes();
    assert.ok(Math.abs(scaledBody - body * scale) < 0.01);
    assert.ok(Math.abs(scaledTitle - title * scale) < 0.01);
    assert.deepEqual(unchanged, [card, mode]);
    assert.equal(await get('.prompt-text').textContent(), original);
  }
  await action('copy-current');
  await page.waitForFunction(text => window.copied === text, original);
  if (browser) {
    const detail = await get('#detail').boundingBox();
    assert.ok(detail.x + detail.width <= (await get('.collection').boundingBox()).x + 1);
    await work.press('Shift+F10');
    await page.getByRole('menuitem', { name: 'New subfolder' }).click();
    assert.equal(await get('#form-dialog [name=parentId]').inputValue(), 'work');
    await page.keyboard.press('Escape');
    await get('#form-dialog').waitFor({ state: 'hidden' });
    for (const [toggle, group] of [['#library-more', '#library-actions [data-kind=trash]'],
      ['#filters-toggle', '#filters [data-kind=category]']]) {
      const button = get(toggle);
      await button.press('Enter');
      await wait(group);
      assert.equal(await button.getAttribute('aria-expanded'), 'true');
      await page.keyboard.press('Escape');
      assert.equal(await button.getAttribute('aria-expanded'), 'false');
      assert.ok(await button.evaluate(el => document.activeElement === el));
    }
  }
  await shot('library');
  if (browser) {
    await get('#notification').waitFor({ state: 'hidden' });
    await click('#library-more');
    await page.evaluate(() => {
      const open = window.open;
      window.open = () => null;
      try { document.querySelector('#sidebar-popout').click(); }
      finally { window.open = open; }
    });
    await wait('#notification');
  }
  await get('#search').fill('Thoughtful editor');
  const child = await popOut();
  assert.equal(await child.inputValue('#search'), 'Thoughtful editor');
  if (browser) await child.setViewportSize({ width: 380, height: 620 });
  else {
    const movable = await client.evaluate(({ BrowserWindow }) => {
      const sidebar = BrowserWindow.getAllWindows().find(win => win.webContents.getURL() === 'about:blank');
      sidebar.setSize(400, 620);
      return sidebar.isMovable() && sidebar.isResizable() && sidebar.getSize()[0] === 400;
    });
    assert.ok(movable);
    assert.equal(await child.evaluate(() => window.open('', 'extra') === null), true);
  }
  const opposite = await get('#theme-toggle').getAttribute('data-target');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await click('#theme-toggle');
  await child.waitForSelector('html[data-theme="' + opposite + '"]');
  await get('#theme-toggle').click({ modifiers: ['Shift'] });
  await child.waitForSelector('html:not([data-theme])');
  await child.locator('.prompt-card').press('Shift+F10');
  await child.evaluate(() => window.dispatchEvent(new Event('resize')));
  await child.getByRole('menuitem', { name: 'Move to folder…' }).click();
  await wait('#form-dialog[open]');
  await child.waitForSelector('.collection[inert]');
  await page.keyboard.press('Escape');
  await child.waitForSelector('.collection:not([inert])');
  await child.click('.prompt-card[data-id="thoughtful-editor"]');
  await wait('#detail .detail-title:has-text("Thoughtful editor")');
  await child.click('#filters-toggle');
  await child.waitForSelector('#filters [data-kind=category]');
  await child.keyboard.press('Escape');
  await child.waitForSelector('#filters-toggle:focus');
  await page.keyboard.press('Control+k');
  await child.waitForSelector('#search:focus');
  await child.fill('#search', 'Research brief');
  await child.click('.prompt-card[data-id="research-brief"]');
  await wait('#detail .detail-title:has-text("Research brief")');
  await dock(child);
  await wait('#workspace.sidebars-right .prompt-card[data-id="research-brief"][aria-current=true]');
  assert.equal(await get('#search').inputValue(), 'Research brief');
  await click('#clear-search');
  await action('fill-copy');
  await get('.fill-value').fill('urban gardens');
  await wait('.fill-preview mark:has-text("urban gardens")');
  assert.equal(await get('.collection').isVisible(), false);
  const briefTab = '#open-prompts .document-title[data-id=research-brief]';
  const editorTab = '#open-prompts .document-title[data-id=thoughtful-editor]';
  await click(editorTab);
  await get(editorTab).press('ArrowRight');
  assert.ok(await get('.document-title:focus').isVisible());
  await click('#tab-template');
  await click(briefTab);
  assert.equal(await get('.fill-value').inputValue(), 'urban gardens');
  await click(editorTab);
  assert.equal(await get('#tab-template').getAttribute('aria-selected'), 'true');
  await click('#tab-prompt');
  await click('#open-prompts [data-action=close-document][data-id=thoughtful-editor]');
  await click(briefTab);
  assert.equal(await get(briefTab).count(), 1);
  assert.equal(await get('.fill-value').inputValue(), 'urban gardens');
  await shot('fill');
  await click('#fill-panel [type=submit]');
  await page.waitForFunction(() => window.copied?.includes('urban gardens'));
  await action('clear-values');
  assert.equal(await get('.fill-value').inputValue(), '');
  assert.equal(await get('.prompt-text').textContent(), original);
  await action('close-fill');
  assert.equal(await get('#fill-panel').isVisible(), false);
  await page.keyboard.press('Control+k');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'search');
  await get('#search').fill('Research brief');
  await action('copy-result');
  await page.waitForFunction(() => window.copied.includes('{{topic}}'));
  await click('#clear-search');
  await get('[data-id="research-brief"].prompt-card').press('Shift+F10');
  await wait('.context-menu');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Escape');
  await click('#new-prompt');
  await get('#prompt-editor [name=title]').fill('Garden notes');
  await answer(page, browser, false);
  await click(briefTab);
  assert.equal(await get('#prompt-editor [name=title]').inputValue(), 'Garden notes');
  await get('#prompt-editor [name=folderId]').selectOption('');
  await get('.text-editor').fill('List three plants for a sunny balcony.');
  await get('#search').fill('Research brief');
  await click('#tab-template');
  await get('.text-editor').fill('Draft a short gardening question.');
  await click('#clear-search');
  await click('#tab-prompt');
  assert.equal(await get('.text-editor').inputValue(), 'List three plants for a sunny balcony.');
  await click('#tab-template');
  assert.equal(await get('.text-editor').inputValue(), 'Draft a short gardening question.');
  await click('#prompt-editor [type=submit]');
  await wait('[data-action=edit-prompt]');
  await click('#tab-prompt');
  await action('edit-prompt');
  await get('.text-editor').fill('List three herbs for a sunny balcony.\nExplain how often to water each one.');
  await click('#prompt-editor [type=submit]');
  await action('history');
  await click('[data-version="0"]');
  await action('name-version');
  await get('[name=label]').fill('First draft');
  await submit();
  await wait('[data-version="0"]:has-text("First draft")');
  await action('compare');
  await wait('.compare-line.added');
  await shot('history');
  await action('restore-version');
  await wait('[data-version="2"]');
  await action('close-history');
  await action('favorite');
  await wait('[data-action=favorite][aria-pressed=true]');
  await showTree();
  const unfiled = folderButton('');
  assert.equal(await unfiled.locator('.nav-count').innerText(), '1');
  if (await unfiled.getAttribute('aria-expanded') === 'false') await unfiled.click();
  await wait('.prompt-card:has-text("Garden notes")');
  await click('#prompt-more');
  await page.getByRole('menuitem', { name: 'Move to Trash…' }).click();
  await submit();
  await get('#form-dialog').waitFor({ state: 'hidden' });
  await navigate('trash');
  await action('restore-prompt');
  await wait('.blank-state h2:has-text("Trash is empty")');
  await navigate('all');
  await zoom.selectOption('80%');
  await click('#mode-switch');
  await wait('#mode-switch[aria-pressed=true]');
  await wait('#global-search #search[placeholder="Search stories"]');
  await wait('#documents[aria-label="Open stories"]');
  await click('#collection-toggle');
  await wait('#sidebar.open');
  await click('#library-more');
  await wait('#library-actions #export');
  assert.equal(await get('#sidebar').isVisible(), false);
  await page.keyboard.press('Escape');
  assert.equal(await get('#prompt-mode').getAttribute('aria-pressed'), 'false');
  await click('#new-prompt');
  await get('#form-dialog [name=title]').fill('The rooftop garden');
  await submit();
  for (const [title, text] of [['The empty roof', 'Describe a bare rooftop just before sunrise.'],
    ['First seedlings', 'Show the neighbors planting herbs in wooden boxes.'],
    ['Harvest day', 'Write the final scene at a shared summer supper.']]) {
    await action('add-step');
    await get('[name=stepTitle]').fill(title);
    await get('[name=text]').fill(text);
    await get('[name=text]').press('Control+Enter');
    await wait('.story-step strong:has-text("' + title + '")');
  }
  const steps = get('.story-step .version-text');
  const storyText = await steps.allTextContents();
  const checkStorySize = async scale => {
    const fonts = await steps.evaluateAll(nodes => nodes.map(node => parseFloat(getComputedStyle(node).fontSize)));
    assert.equal(fonts.length, 3);
    for (const size of fonts) assert.ok(Math.abs(size - body * scale) < 0.01,
      'Expected story text at ' + body * scale + 'px, got ' + size + 'px');
    assert.deepEqual(await steps.allTextContents(), storyText);
  };
  await checkStorySize(0.8);
  for (const scale of [2, 0.5, 1]) {
    await zoom.selectOption(scale * 100 + '%');
    await checkStorySize(scale);
  }
  await shot('story');
  await checkHeaderMenus('#mode-switch', '.story-step .version-text', 'Edit prompt');
  await click('#library-toggle');
  assert.equal(await get('.collection').isVisible(), false);
  assert.ok(await get('#detail [data-action=add-step]').isVisible());
  await click('#new-document');
  await get('#form-dialog [name=title]').fill('Second story');
  await submit();
  await wait('.current .document-title:has-text("Second story")');
  assert.equal(await get('.document-title').count(), 2);
  await click('.document-title:has-text("The rooftop garden")');
  await checkStorySize(1);
  await page.keyboard.press('Control+k');
  await get('#search').fill('wooden boxes');
  await wait('#story-controls [data-story-select]:has-text("The rooftop garden")');
  assert.equal(await get('#story-controls [data-story-select]').count(), 1);
  await get('#search').press('Enter');
  await wait('#story-controls .outline-row');
  await click('.document:has-text("Second story") [data-action=close-document]');
  assert.equal(await get('.document-title').count(), 1);
  await click('#collection-toggle');
  await click('#navigation [data-story-select]:has-text("Second story")');
  await action('delete-story');
  await submit();
  await wait('.story-step');
  await get('.outline-row button').nth(1).click();
  assert.equal(await get('.outline-row button').nth(1).getAttribute('aria-current'), 'true');
  await zoom.selectOption('125%');
  await action('step-down');
  await wait('.story-step:first-child strong:has-text("First seedlings")');
  await action('undo-story');
  await wait('.story-step:first-child strong:has-text("The empty roof")');
  await action('copy-range');
  await submit();
  await page.waitForFunction(() => window.copied.includes('summer supper'));
  console.log('Verified both editors and undo.');
  await action('edit-step');
  await get('[name=text]').fill('Keep my changes');
  await answer(page, browser, false);
  await page.keyboard.press('Escape');
  await wait('#form-dialog[open]');
  await answer(page, browser, true);
  await page.keyboard.press('Escape');
  await click('#prompt-mode');
  await wait('#prompt-mode[aria-pressed=true]');
  assert.equal(await get('#mode-switch').getAttribute('aria-pressed'), 'false');
  await wait('.prompt-text');
  await wait('#documents[aria-label="Open prompts"]');
  assert.equal(await get('.document-title:has-text("The rooftop garden")').count(), 0);
  assert.ok(Math.abs(await fontSize('.prompt-text') - body * 1.25) < 0.01);
  await zoom.selectOption('100%');
  console.log('Story zoom, mode switching and draft cancellation checked.');
  await openPicker(page);
  const cards = get('#theme-grid .theme-card');
  const values = selector => get(selector).evaluateAll(list => list.map(item => item.value));
  assert.equal(await cards.count(), pairCount);
  assert.equal(await get('#theme-grid .theme-variant:visible').count(), pairCount);
  assert.ok(await get('.system-card input').isChecked());
  await shot('themes');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const current = await get('#theme-toggle').getAttribute('data-current');
  const initial = bundled.themes.filter(theme => theme.appearance === current)
    .sort((a, b) => a.name.localeCompare(b.name));
  assert.deepEqual(await values('#theme-grid input'), initial.map(theme => theme.id));
  const apple = initial[0];
  const other = current === 'light' ? 'Dark' : 'Light';
  const preview = cards.first().locator('.theme-variant');
  assert.equal(await preview.getAttribute('aria-label'), 'Preview Apple (' + other + '). Select the card to apply it.');
  await preview.press('Space');
  assert.equal(await cards.first().locator('input').inputValue(), apple.pairedThemeId);
  assert.equal(await get('html').getAttribute('data-custom-theme'), null);
  const candidate = bundled.themes.find(t => t.id === apple.pairedThemeId);
  const previewFills = await cards.first().locator('.theme-preview').evaluate(el => {
    const labels = [...el.querySelectorAll('text')];
    const label = text => labels.find(item => item.textContent === text);
    const fill = node => getComputedStyle(node).fill;
    const row = label('Travel journal');
    const search = label('Search').previousElementSibling;
    const copy = label('Copy').parentElement;
    return [fill(row.previousElementSibling), fill(row), fill(search.previousElementSibling),
      getComputedStyle(search).stroke, fill(copy.previousElementSibling), fill(copy),
      getComputedStyle(label('Prompts').parentElement.nextElementSibling).stroke];
  });
  assert.deepEqual(previewFills, ['selectedBackground', 'selectedForeground', 'inputBackground', 'inputText',
    'primaryAction', 'onPrimaryAction', 'graphicAccent'].map(role => 'rgb(' +
      candidate.swatches[candidate.roles[role]].slice(1).match(/../g).map(pair => parseInt(pair, 16)).join(', ') + ')'));
  await cards.first().locator('input').press('Enter');
  assert.equal(await get('html').getAttribute('data-custom-theme'), apple.pairedThemeId);
  await preview.click();
  assert.equal(await get('#theme-grid input:checked').count(), 0);
  assert.equal(await get('html').getAttribute('data-custom-theme'), apple.pairedThemeId);
  await page.keyboard.press('Escape');
  await openPicker(page);
  assert.equal(await get('#theme-grid input:checked').inputValue(), apple.pairedThemeId);
  await click('#close-themes');
  await click('#theme-toggle');
  assert.equal(await get('html').getAttribute('data-custom-theme'), apple.id);
  await get('#theme-toggle').click({ button: 'right' });
  assert.equal(await get('html').getAttribute('data-custom-theme'), null);
  assert.equal(await get('html').getAttribute('data-theme'), null);
  await openPicker(page);
  const manage = await get('#manage-themes').boundingBox();
  const done = await get('#close-themes').boundingBox();
  assert.ok(manage.x + manage.width < done.x && Math.abs(manage.y - done.y) < 2);
  await click('#manage-themes');
  assert.deepEqual(await values('#installed-themes input'), managerIds(bundled.themes));
  if (capture && browser) {
    const box = get('#installed-themes input[value="' + bundled.themes[1].id + '"]');
    await box.check();
    await shot('theme-manager');
    await box.uncheck();
  }
  assert.ok(await get('#remove-themes').isDisabled());
  const upload = files => get('#theme-files').setInputFiles(files);
  const feedback = text => wait('#manager-status:has-text("' + text + '")');
  const [first, second] = catalog.themes;
  await upload([themeFile(first), themeFile({ ...second, roles: {} }, 'broken.json')]);
  await feedback('No themes were added');
  assert.equal(await cards.count(), pairCount);
  if (browser) {
    await page.route('**/api/themes', route => route.request().method() === 'POST'
      ? route.fulfill({ status: 503, json: { error: 'Unavailable' } }) : route.continue());
    await upload(themeFile(first));
    await feedback('Could not save themes');
    assert.equal(await cards.count(), pairCount);
    await page.unroute('**/api/themes');
  }
  const chooser = page.waitForEvent('filechooser');
  await click('#add-themes');
  await (await chooser).setFiles(themeFile(first));
  await feedback('Added 1 theme');
  await click('#close-theme-manager');
  await wait('#theme-grid input');
  await checkWidth('single theme');
  await click('#manage-themes');
  await upload(themeFile({ ...first, id: first.id.toUpperCase(), name: 'Duplicate' }));
  await feedback('already in your collection');
  await upload(themeFile());
  await feedback('Skipped duplicate');
  assert.deepEqual(await values('#installed-themes input'), managerIds(installed));
  if (browser) await checkThemeExports(page);
  else await checkDesktopSplit(page, client);
  await click('#close-theme-manager');
  await wait('#theme-grid input');
  assert.equal(await get('#themes-button').getAttribute('aria-label'), 'Color themes');
  const palette = await get('#themes-button').boundingBox();
  const toggleBox = await get('#theme-toggle').boundingBox();
  assert.equal(toggleBox.width, palette.width);
  assert.equal(toggleBox.height, palette.height);
  assert.equal(toggleBox.x - palette.x - palette.width, 6);
  const ids = await values('#theme-grid input');
  const displayed = [...initial, ...catalog.themes].sort((a, b) => a.name.localeCompare(b.name));
  assert.deepEqual(ids, displayed.map(t => t.id));
  const previews = get('#theme-grid .theme-preview:visible');
  assert.equal(await previews.count(), ids.length);
  const details = await cards.evaluateAll(rows => rows.map(row => {
    const preview = row.querySelector('.theme-preview[aria-hidden=true]');
    return {
      name: row.querySelector('strong').textContent,
      mode: row.querySelector('.theme-variant:not([hidden])') ? null : row.querySelector('small').textContent,
      description: row.querySelector('.theme-description').textContent,
      swatches: [...row.querySelectorAll('.theme-swatches span')].map(s => getComputedStyle(s).backgroundColor),
      palette: Object.fromEntries([...preview.style].filter(key => key.startsWith('--scheme-'))
        .map(key => [key, preview.style.getPropertyValue(key)])),
    };
  }));
  assert.deepEqual(details, displayed.map(t => ({
    name: t.name, mode: t.pairedThemeId ? null : t.appearance === 'dark' ? 'Dark' : 'Light', description: t.description,
    swatches: Object.values(t.swatches).map(hex =>
      'rgb(' + hex.slice(1).match(/../g).map(pair => parseInt(pair, 16)).join(', ') + ')'),
    palette: Object.fromEntries(Object.entries(t.roles).map(([role, key]) => ['--scheme-' + role, t.swatches[key]])),
  })));
  const selectedCards = () => cards.evaluateAll(rows => rows.filter(row =>
    getComputedStyle(row.querySelector('.theme-check'), '::before').content !== 'none'
  ).map(row => row.querySelector('input:checked')?.value));
  const columns = await cards.evaluateAll(rows => rows.findIndex(row => row.offsetTop !== rows[0].offsetTop));
  assert.ok(columns > 0);
  await get('.system-card input').focus();
  for (const [key, index] of [['ArrowDown', 0], ['ArrowRight', 1], ['ArrowLeft', 0],
    ['ArrowDown', columns], ['ArrowUp', 0], ['End', -1], ['Home', null]]) {
    const id = index === null ? null : (await values('#theme-grid input')).at(index);
    await page.keyboard.press(key);
    assert.equal(await get('html').getAttribute('data-custom-theme'), id);
    assert.equal(await get('#themes-dialog input:checked:focus').inputValue(), id ?? 'system');
    assert.deepEqual(await selectedCards(), id ? [id] : []);
    assert.ok(await get('#themes-dialog').isVisible());
  }
  for (const theme of installed) {
    if (theme.pairedThemeId && !await get('#theme-grid input[value="' + theme.id + '"]').count()) {
      await cards.filter({ has: get('input[value="' + theme.pairedThemeId + '"]') }).locator('.theme-variant').click();
    }
    await click('#theme-grid input[value="' + theme.id + '"]');
    assert.equal(await get('html').getAttribute('data-custom-theme'), theme.id);
    assert.deepEqual(await selectedCards(), [theme.id]);
    assert.equal(await get('html').getAttribute('data-theme'), theme.appearance);
    // Samples must preserve every role exactly. The live UI can adjust text for contrast.
    const colors = await get('#theme-grid .theme-card:has(input:checked) .theme-preview').evaluate(el => Object.fromEntries([...el.style]
      .filter(key => key.startsWith('--scheme-')).map(key => [key.slice(9), el.style.getPropertyValue(key)])));
    assert.deepEqual(colors, Object.fromEntries(Object.entries(theme.roles).map(([role, key]) => [role, theme.swatches[key]])));
    assert.equal(await get('html').evaluate(el => el.style.getPropertyValue('--scheme-appBackground')), colors.appBackground);
    const icon = theme.appearance === 'dark' ? 'moon' : 'sun';
    assert.ok(await get('#theme-toggle [data-icon="' + icon + '"] svg').isVisible());
    await checkWidth(theme.id);
  }
  await page.emulateMedia({ forcedColors: 'active' });
  await page.waitForFunction(() => !document.documentElement.dataset.customTheme);
  assert.equal(await previews.count(), 0);
  assert.deepEqual(await selectedCards(), [catalog.themes.at(-1).id]);
  assert.ok(await get('#theme-toggle').isEnabled());
  assert.equal(await get('#theme-toggle').getAttribute('aria-label'), 'Use system default');
  await page.emulateMedia({ forcedColors: 'none' });
  await page.waitForFunction(() => !!document.documentElement.dataset.customTheme);
  assert.equal(await previews.count(), ids.length);
  await click('#close-themes');
  await wait('#themes-button:focus');
  // Return to the native desktop scheme before testing the manual overrides.
  if (!browser) await page.emulateMedia({ colorScheme: null });
  for (const current of ['light', 'dark']) {
    const choice = catalog.themes.find(t => t.appearance === current);
    await openPicker(page);
    await click('#theme-grid input[value="' + choice.id + '"]');
    await page.keyboard.press('Escape');
    await wait('#themes-button:focus');
    const target = current === 'light' ? 'dark' : 'light';
    const button = get('#theme-toggle');
    assert.equal(await button.getAttribute('title'),
      'Click to switch to ' + target + ' mode. Right-click or Shift-click to restore System Default.');
    await button.click();
    await page.waitForFunction(expected => !document.documentElement.dataset.customTheme &&
      document.querySelector('#theme-toggle').dataset.current === expected, target);
    assert.equal(await get('html').getAttribute('data-theme'), target);
    assert.equal(await button.getAttribute('aria-label'), 'Switch to ' + current + ' mode');
    assert.ok(await button.locator(target === 'dark' ? '[data-icon="moon"]' : '[data-icon="sun"]').isVisible());
  }
  await page.emulateMedia({ forcedColors: 'active' });
  await wait('#theme-toggle[data-target=system]');
  await click('#theme-toggle');
  assert.equal(await get('html').getAttribute('data-theme'), null);
  await page.emulateMedia({ forcedColors: 'none' });
  await openPicker(page);
  await click('.system-card input');
  await get('#theme-grid').evaluate(el => { el.scrollTop = 0; });
  await click('#close-themes');
  await page.emulateMedia({ colorScheme: 'dark' });
  const toggle = get('#theme-toggle');
  await page.waitForFunction(() => document.querySelector('#theme-toggle').dataset.target === 'light');
  for (const [target, icon] of [['light', 'moon'], ['dark', 'sun']]) {
    assert.equal(await toggle.getAttribute('aria-label'), 'Switch to ' + target + ' mode');
    assert.equal(await toggle.getAttribute('title'),
      'Click to switch to ' + target + ' mode. Right-click or Shift-click to restore System Default.');
    assert.ok(await toggle.locator('[data-icon="' + icon + '"] svg').isVisible());
    if (target === 'light') {
      await toggle.press('Enter');
      // Electron can apply a Windows theme change in the next view transition.
      await wait('#theme-toggle[data-target=dark]');
    }
  }
  assert.equal(await get('html').getAttribute('data-theme'), 'light');
  await click('#theme-toggle');
  await page.waitForFunction(() => document.querySelector('#theme-toggle').dataset.target === 'light');
  assert.equal(await get('html').getAttribute('data-theme'), 'dark');
  await get('#theme-toggle').click({ modifiers: ['Shift'] });
  assert.equal(await get('html').getAttribute('data-theme'), null);
  await click('#library-more');
  await click('#sidebar-position');
  await wait('#workspace:not(.sidebars-right)');
  const sidebar = await popOut();
  await click('#mode-switch');
  await sidebar.waitForSelector('#story-controls [data-action=add-step]');
  assert.equal(await sidebar.locator('.outline-row').count(), 3);
  await click('#prompt-mode');
  await sidebar.waitForSelector('.prompt-card');
  await openPicker(page);
  await click('#theme-grid input[value="' + first.id + '"]');
  await page.keyboard.press('Escape');
  await get('#themes-dialog').waitFor({ state: 'hidden' });
  await sidebar.waitForSelector('html[data-custom-theme="' + first.id + '"]');
  await sidebar.close();
  await wait('#workspace:not(.sidebars-right) #library-more');
  const list = await get('.collection').boundingBox();
  assert.ok(list.x + list.width <= (await get('#detail').boundingBox()).x + 1);
  const reopened = await popOut();
  await reopened.click('#new-prompt');
  await wait('#prompt-editor');
  const draftTitle = get('#prompt-editor [name=title]');
  await draftTitle.fill('Unsaved while detached');
  await dock(reopened);
  assert.equal(await draftTitle.inputValue(), 'Unsaved while detached');
  await draftTitle.fill('');
  await action('cancel-editor');
  if (browser) {
    await get('#import-file').setInputFiles({ name: 'damaged.json', mimeType: 'application/json',
      buffer: Buffer.from([123, 34, 255, 34, 58, 49, 125]) });
    await wait('#notification:has-text("valid UTF-8 JSON")');
    await page.route('**/api/library', route => route.abort());
    await click('#library-more');
    await click('#export');
    await wait('#notification:has-text("Could not reach")');
    await page.unroute('**/api/library');
    const pending = page.waitForEvent('download');
    await click('#library-more');
    await click('#export');
    const download = await pending;
    assert.match(download.suggestedFilename(), /^JAM Prompt Library .+\.json$/);
    const file = await download.path();
    const backup = JSON.parse(await readFile(file));
    assert.equal(backup.format, 'ai-prompt-library');
    assert.equal(backup.prompts.length, 7);
    assert.equal(backup.stories.length, 1);
    await click('#library-more');
    const chooser = page.waitForEvent('filechooser');
    await click('#import');
    await (await chooser).setFiles(file);
    await click('[value=replace]');
    await submit();
    await wait('.dialog-error:has-text("Confirm replacement")');
    await click('[name=confirm]');
    await submit();
    await wait('#notification:has-text("Library imported")');
    await showTree();
    await click('#filters-toggle');
    await action('new-category');
    await get('#form-dialog [name=name]').fill('Études');
    await get('[name=color][value=teal]').check();
    await submit();
    await get('#form-dialog').waitFor({ state: 'hidden' });
    await click('#filters-toggle');
    await wait('[data-kind=category]:has-text("Études")');
    await click('[data-kind=category][data-id=research]');
    assert.deepEqual((await get('.card-title').allTextContents()).sort(), ['Explain a tricky concept', 'Research brief']);
    await showTree();
    await action('new-folder');
    await get('#form-dialog [name=name]').fill('Café notes');
    await submit();
    const folder = get('.folder-row:has-text("Café notes")');
    const brief = get('.prompt-card[data-id="research-brief"]');
    await folder.waitFor();
    if (await work.getAttribute('aria-expanded') === 'false') await work.click();
    await brief.dragTo(folder);
    await wait('#notification:has-text("Prompt moved to Café notes")');
    assert.equal(await folder.locator('.nav-count').innerText(), '1');
    assert.equal(await work.locator('.nav-count').innerText(), '3');
    const destination = folder.locator('[data-kind=folder]');
    await destination.press('ArrowLeft');
    assert.equal(await brief.count(), 0);
    await destination.press('ArrowRight');
    await brief.click();
    await get('#search').fill('Research brief');
    // The drop targets in search results appear only after the drag starts.
    const start = await brief.boundingBox();
    await page.mouse.move(start.x + 20, start.y + 15);
    await page.mouse.down();
    try {
      await page.mouse.move(start.x + 20, start.y + 35, { steps: 4 });
      const root = get('#drop-folders [data-drop=""]');
      await root.waitFor();
      const end = await root.boundingBox();
      await page.mouse.move(end.x + 20, end.y + 15, { steps: 6 });
    } finally {
      await page.mouse.up();
    }
    await wait('#notification:has-text("Prompt moved to library root")');
    await click('#clear-search');
    assert.equal(await unfiled.locator('.nav-count').innerText(), '2');
    await brief.press('Shift+F10');
    await page.getByRole('menuitem', { name: 'Move to folder…' }).click();
    await get('#form-dialog [name=folderId]').selectOption({ label: 'Café notes' });
    await submit();
    await get('#form-dialog').waitFor({ state: 'hidden' });
    assert.equal(await folder.locator('.nav-count').innerText(), '1');
    assert.equal(await unfiled.locator('.nav-count').innerText(), '1');
    await action('pin');
    await wait('[data-action=pin][aria-pressed=true]');
    await navigate('pinned');
    await brief.waitFor();
    assert.equal(await get('.prompt-card').count(), 2);
    await navigate('all');
    await click('#filters-toggle');
    await get('#sort').selectOption('title');
    if (await get('#filters').isVisible()) await page.keyboard.press('Escape');
    const titles = await get('.prompt-card .card-title').allTextContents();
    assert.equal(titles.length, 7);
    assert.deepEqual(titles.slice(0, 2), ['Research brief', 'Thoughtful editor']);
    assert.deepEqual(titles.slice(2), await page.evaluate(list => list.sort((a, b) => a.localeCompare(b)), titles.slice(2)));
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
    await get('html').evaluate(el => { el.style.fontSize = '125%'; });
    for (const width of [1280, 900, 480]) {
      await page.setViewportSize({ width, height: 720 });
      if (!await get('#search').isVisible()) await click('#sidebar-toggle');
      await checkWidth(width);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      assert.ok(await get('#search').evaluate(input => input.clientWidth >= 60));
      if (await get('#sidebar-toggle[aria-expanded=true]').isVisible()) await page.keyboard.press('Escape');
      await openPicker(page);
      await checkWidth('theme cards at ' + width);
      assert.ok(await cards.first().evaluate(card => card.clientWidth <= card.parentElement.clientWidth));
      await click('#close-themes');
    }
    await get('html').evaluate(el => { el.style.removeProperty('font-size'); });
    for (const width of [800, 960]) {
      await page.setViewportSize({ width, height: 720 });
      for (let side = 0; side < 2; side++) {
        await click('#library-more');
        const bounds = await get('#library-actions').boundingBox();
        assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= width + 1, 'Clipped menu at ' + width);
        await click('#sidebar-position');
      }
    }
    await page.setViewportSize({ width: 375, height: 660 });
    await get('.collection #search').waitFor({ state: 'attached' });
    if (!await get('#search').isVisible()) await click('#sidebar-toggle');
    await get('#search').fill('nonexistent title');
    await click('#new-prompt');
    await action('cancel-editor');
    if (!await get('#search').isVisible()) await click('#sidebar-toggle');
    await wait('#prompt-list h2:has-text("No matches")');
    await click('#clear-search');
    await brief.click();
    await wait('.prompt-text mark');
    await checkWidth(375);
    await action('fill-copy');
    await wait('.fill-value');
    await page.keyboard.press('Escape');
    await click('#sidebar-toggle');
    await wait('#search');
    assert.equal(await get('#sidebar-toggle').getAttribute('aria-expanded'), 'true');
    await page.keyboard.press('Escape');
    assert.equal(await get('#sidebar-toggle').getAttribute('aria-expanded'), 'false');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 375);
    await page.setViewportSize({ width: 1366, height: 820 });
  }
  await click('#new-prompt');
  await zoom.selectOption('70%');
  await get('#prompt-editor [name=title]').fill('Recover this draft');
  console.log('Draft created for reopen check.');
  await page.evaluate(() => localStorage.setItem('ai-prompt-edit:damaged', '{'));
  return first.id;
}

async function checkSharing(page, mode, client) {
  const { dir, cleanup } = await isolate('JAM live library ');
  const path = join(dir, 'Garden team.json');
  const previous = process.env.PROMPT_LIBRARY_DATA;
  let peer;
  try {
    process.env.PROMPT_LIBRARY_DATA = join(dir, 'peer');
    peer = await import('../src/store.mjs?peer=' + mode);
    const read = async () => (await peer.libraryRequest()).body;
    const write = async (action, id, values) => {
      const { revision, shared } = await read();
      const { status, body } = await peer.libraryRequest({ action, id, values, revision, shared });
      assert.equal(status, 200, body.error);
      return body;
    };
    const submit = '#form-dialog [type=submit]';
    const save = '#prompt-editor [type=submit]';
    await page.waitForSelector('[data-action=edit-prompt]');
    await page.click('#library-toggle');
    await page.click('#library-more');
    await page.click('#sharing');
    await page.check('[name=mode][value=create]');
    if (mode === 'desktop') {
      await client.evaluate(({ dialog }, filePath) => {
        globalThis.originalSave = dialog.showSaveDialog;
        dialog.showSaveDialog = async () => ({ canceled: false, filePath });
      }, path);
      try {
        await page.click('[data-action=browse-share]');
        await page.waitForFunction(path => document.querySelector('[name=path]').value === path, path);
      } finally {
        await client.evaluate(({ dialog }) => { dialog.showSaveDialog = globalThis.originalSave; });
      }
    } else await page.fill('[name=path]', path);
    await page.click(submit);
    await page.waitForSelector('#shared-status');
    await write('sharing', null, { mode: 'connect', path });
    const id = await page.getAttribute('.document.current .document-title', 'data-id');
    const update = async (title, text) => {
      const p = (await read()).prompts.find(item => item.id === id);
      await write('savePrompt', id, { title, prompt: text, template: p.template.at(-1).text,
        folderId: p.folderId, categoryId: p.categoryId });
    };
    await page.evaluate(() => {
      const request = window.fetch;
      window.libraryReads = 0;
      window.fetch = (url, options) => {
        if (String(url).startsWith('/api/library') && !options?.method) window.libraryReads++;
        return request(url, options);
      };
    });
    const reads = () => page.evaluate(() => window.libraryReads);
    await update('Shared garden', 'First draft');
    await delay(12_500);
    assert.equal(await reads(), 0, 'no idle shared reads');
    await page.click('#library-toggle');
    await page.waitForSelector('.detail-title:has-text("Shared garden")');
    await page.click('[data-action=edit-prompt]');
    await page.waitForSelector('.text-editor');
    const beforeTyping = await reads();
    await page.fill('.text-editor', '');
    await page.locator('.text-editor').pressSequentially('New flowers');
    assert.equal(await reads(), beforeTyping, 'typing does not poll');
    await update('Garden renamed', 'First draft');
    await page.click(save);
    await page.waitForSelector('.detail-title:has-text("Garden renamed")');
    assert.equal((await read()).prompts.find(p => p.id === id).prompt.at(-1).text, 'New flowers');

    await update('Garden renamed', 'Latest flowers');
    await page.click('[data-action=edit-prompt]');
    await page.waitForSelector('.text-editor');
    assert.equal(await page.inputValue('.text-editor'), 'Latest flowers');
    await page.fill('.text-editor', 'Local flowers');
    await update('Garden renamed', 'Remote herbs');
    await page.click(save);
    await page.click('#conflict-dialog [value=cancel]');
    assert.equal(await page.inputValue('.text-editor'), 'Local flowers');
    await page.click(save);
    await page.click('#conflict-dialog [value=copy]');
    await page.waitForSelector('[data-action=edit-prompt]');
    const prompts = (await read()).prompts;
    assert.equal(prompts.find(p => p.id === id).prompt.at(-1).text, 'Remote herbs');
    assert.ok(prompts.some(p => p.id !== id && p.prompt.at(-1).text === 'Local flowers'));

    const story = await write('createStory', null, { title: 'A garden tour' });
    await write('addStep', story.id, { text: 'At the gate' });
    await page.reload();
    await page.waitForSelector('#shared-status');
    await page.click('#mode-switch');
    await page.waitForSelector('[data-action=edit-step]');
    const stepId = (await read()).stories[0].steps[0].id;
    await write('editStep', story.id, { stepId, text: 'At the arch' });
    await page.click('[data-action=edit-step]');
    await page.waitForSelector('#form-dialog [name=text]');
    assert.equal(await page.inputValue('#form-dialog [name=text]'), 'At the arch');
    await page.fill('#form-dialog [name=text]', 'Through the gate');
    await write('deleteStory', story.id);
    await page.click(submit);
    await page.click('#conflict-dialog [value=copy]');
    await page.waitForSelector('.story-step .version-text:has-text("Through the gate")');
    const stories = (await read()).stories;
    assert.equal(stories.length, 1);
    assert.notEqual(stories[0].id, story.id);

    await rename(path, path + '.offline');
    await page.reload();
    await page.waitForSelector('#shared-status[data-error]');
    await rename(path + '.offline', path);
    await page.click('[data-action=retry]');
    await page.waitForSelector('#shared-status:not([data-error])');
    await page.click('#shared-status');
    await page.click(submit);
    await page.waitForSelector('#shared-status', { state: 'hidden' });
    await page.waitForSelector('[data-action=edit-prompt]');
    assert.equal((await read()).prompts.length, 7);
    await page.reload();
    console.log('Shared file, idle silence, interaction refresh, merge, conflicts and reconnect passed.');
  } finally {
    if (previous === undefined) delete process.env.PROMPT_LIBRARY_DATA;
    else process.env.PROMPT_LIBRARY_DATA = previous;
    try { await peer?.closeLibrary(); } finally { await cleanup(); }
  }
}

async function run(mode) {
  const browser = mode === 'browser';
  const dir = await mkdtemp(join(tmpdir(), 'JAM UI café '));
  const app = join(dir, 'app');
  const desktop = join(app, 'desktop');
  const jam = join(app, 'assets', 'JAM Themes.json');
  const personal = join(dir, 'User Themes.json');
  const combined = join(dir, 'appearance-v2', 'color-themes.json');
  const env = { ...process.env, PROMPT_LIBRARY_DATA: dir, PROMPT_LIBRARY_PORT: '0' };
  const legacy = { ...catalog.themes[0], id: 'legacy-blue' };
  const oldCollection = JSON.stringify({ schemaVersion: 2, themes: [legacy] });
  const originalFile = join(dir, 'color-themes.json');
  let client, server, page, address;
  async function checkOriginalData() {
    assert.equal(await readFile(originalFile, 'utf8'), oldCollection);
    assert.equal(await readFile(combined, 'utf8'), oldCollection);
    if (browser) {
      assert.deepEqual(await page.evaluate(() => [
        localStorage.getItem('prompt-library.appearance'), localStorage.getItem('prompt-library.themes'),
      ]), [legacy.id, oldCollection]);
    }
  }
  async function launch() {
    if (browser) {
      client = await chromium.launchPersistentContext(join(dir, 'test-browser'), {
        ...(windows ? { channel: 'msedge' } : {
          chromiumSandbox: true, deviceScaleFactor: 1.25,
          env: { ...env, HOME: dir, XDG_CONFIG_HOME: join(dir, 'config'), XDG_CACHE_HOME: join(dir, 'cache'),
            XDG_DATA_HOME: join(dir, 'data'), XDG_STATE_HOME: join(dir, 'state') },
        }),
        headless: true, viewport: { width: 1440, height: 860 }, acceptDownloads: true,
      });
      const firstLaunch = !page;
      page = client.pages()[0];
      if (firstLaunch) {
        // Seed the old profile on this origin before any application script runs.
        await page.goto(address + '/api/status');
        await page.evaluate(([id, data]) => {
          localStorage.setItem('prompt-library.themes', data);
          localStorage.setItem('prompt-library.appearance', id);
          localStorage.setItem('prompt-library.appearance.v2', 'theme:' + id);
        }, [legacy.id, oldCollection]);
      }
      await page.goto(address);
    } else {
      client = await _electron.launch({ executablePath, args: [desktop], env, timeout: 15000 });
      page = await client.firstWindow({ timeout: 12000 });
    }
    page.setDefaultTimeout(9000);
  }
  async function restart() {
    if (browser) await client.close();
    else {
      // Wait for Electron to release the profile before launching it again.
      const closed = desktopExit(client);
      await client.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].destroy());
      assert.equal((await closed)[0], 0);
      client = null;
    }
    await launch();
  }
  try {
    await copyApp(dir);
    await mkdir(join(dir, 'appearance-v2'));
    await writeFile(combined, oldCollection, { flag: 'wx' });
    await writeFile(originalFile, oldCollection, { flag: 'wx' });
    if (browser) {
      server = spawn(process.execPath, [join(app, 'server.mjs')], { env, windowsHide: true, stdio: ['ignore','pipe','inherit'] });
      const [port] = await once(server.stdout, 'data', { signal: AbortSignal.timeout(10000) });
      address = 'http://127.0.0.1:' + String(port).trim();
    }
    await launch();
    await page.waitForSelector('#library-toggle[aria-expanded=false]');
    await checkSharing(page, mode, client);
    await page.waitForSelector('.document-title');
    for (const open of [true, false]) {
      if (await page.isVisible('.collection') !== open) await page.click('#library-toggle');
      await restart();
      await page.waitForSelector('.document-title');
      assert.equal(await page.getAttribute('#library-toggle', 'aria-expanded'), String(open));
      assert.equal(await page.isVisible('.collection'), open);
    }
    console.log('Library reopened and stayed closed across separate restarts.');
    await page.waitForSelector('#themes-button:enabled');
    await openPicker(page);
    assert.ok(await page.isChecked('.system-card input'));
    assert.equal(await page.getAttribute('html', 'data-custom-theme'), null);
    assert.equal(await page.getAttribute('html', 'data-theme'), null);
    // Prove the server is using our disposable location before exercising any deletion.
    assert.equal(await page.locator('#theme-grid input').count(), 0);
    await page.click('#close-themes');
    await assert.rejects(access(jam), { code: 'ENOENT' });
    await assert.rejects(access(personal), { code: 'ENOENT' });
    await writeFile(jam, originalBundle, { flag: 'wx' });
    await openPicker(page);
    assert.equal(await page.locator('#theme-grid input').count(), pairCount);
    assert.equal(await page.locator('#theme-grid .theme-variant:visible').count(), pairCount);
    await page.click('#manage-themes');
    assert.deepEqual(await page.locator('#installed-themes input').evaluateAll(list => list.map(el => el.value)),
      managerIds(bundled.themes));
    await assert.rejects(access(personal), { code: 'ENOENT' });
    await page.click('#close-theme-manager');
    await page.click('#close-themes');
    await checkOriginalData();
    const manual = await page.getAttribute('#theme-toggle', 'data-target');
    await checkFade(page);
    await page.waitForSelector('html[data-theme="' + manual + '"]');
    assert.equal(await page.evaluate(() => localStorage.getItem('prompt-library.appearance.v3')), manual);
    await restart();
    await page.waitForSelector('#theme-toggle[data-current="' + manual + '"]');
    assert.equal(await page.getAttribute('html', 'data-theme'), manual);
    await openPicker(page);
    await page.click('.system-card input');
    await page.click('#close-themes');
    assert.equal(await page.evaluate(() => localStorage.getItem('prompt-library.appearance.v3')), 'system');
    if (browser) {
      for (const [legacy, expected] of [['125%', '125%'], ['70%', '100%']]) {
        await page.evaluate(value => localStorage.setItem('prompt-library.prompt-zoom', value), legacy);
        await page.reload();
        await page.waitForSelector('.document-title');
        assert.equal(await page.inputValue('#prompt-zoom'), expected);
      }
    }
    const theme = await exercise(page, browser, client);
    if (!browser) await client.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(880, 640));
    // Simulate interruption without accepting a native discard prompt.
    console.log('Reopening isolated profile.');
    await restart();
    await page.waitForSelector('#form-dialog[open]');
    await page.waitForSelector('#themes-button:enabled');
    assert.equal(await page.locator('html').getAttribute('data-custom-theme'), theme);
    await checkOriginalData();
    assert.equal(await page.evaluate(() => localStorage.getItem('prompt-library.appearance.v3')), 'theme:' + theme);
    assert.equal(await readFile(jam, 'utf8'), originalBundle);
    const raw = await readFile(personal, 'utf8');
    await page.evaluate(raw => JamPalette.parse(raw), raw);
    const savedThemes = JSON.parse(raw);
    assert.equal(savedThemes.Source, 'https://github.com/JramJAM');
    assert.deepEqual(savedThemes.themes.map(item => item.id), catalog.themes.map(item => item.id));
    assert.equal(await page.inputValue('#prompt-zoom'), '70%');
    await page.waitForSelector('#workspace:not(.sidebars-right)');
    await page.click('#form-dialog [type=submit]');
    await page.waitForSelector('#prompt-editor');
    assert.equal(await page.inputValue('#prompt-editor [name=title]'), 'Recover this draft');
    await answer(page, browser, true);
    await page.click('[data-action=cancel-editor]');
    const readSize = selector => page.locator(selector).first().evaluate(el => parseFloat(getComputedStyle(el).fontSize));
    const reopenedSize = await readSize('.prompt-text');
    await page.click('#mode-switch');
    assert.equal(await readSize('.story-step .version-text'), reopenedSize);
    await page.click('#prompt-mode');
    // A missing, malformed or replaced default collection must not displace a personal choice.
    await rm(jam);
    const reduced = JSON.stringify({ themes: bundled.themes.slice(0, 4) });
    for (const [replacement, pairs] of [[null, 0], ['{', 0], [reduced, 2]]) {
      if (replacement !== null) await writeFile(jam, replacement);
      await openPicker(page);
      assert.equal(await page.getAttribute('html', 'data-custom-theme'), theme);
      assert.equal(await page.locator('#theme-grid input:checked').inputValue(), theme);
      assert.equal(await page.locator('#theme-grid input').count(), catalog.themes.length + pairs);
      await page.click('#close-themes');
      assert.equal(await readFile(personal, 'utf8'), raw);
      if (replacement === null) await assert.rejects(access(jam), { code: 'ENOENT' });
      else assert.equal(await readFile(jam, 'utf8'), replacement);
    }
    await writeFile(jam, originalBundle);
    await openPicker(page);
    await page.click('#manage-themes');
    const checks = page.locator('#installed-themes input');
    await page.check('#installed-themes input[value="' + bundled.themes[0].id + '"]');
    await page.check('#installed-themes input[value="' + theme + '"]');
    await page.click('#remove-themes');
    await page.click('#cancel-theme-removal');
    assert.equal(await checks.count(), installed.length);
    await page.click('#remove-themes');
    await page.click('#confirm-theme-removal');
    await page.waitForSelector('#manager-status:has-text("Removed 2 themes")');
    assert.equal(await checks.count(), installed.length - 2);
    assert.deepEqual(JSON.parse(await readFile(jam, 'utf8')).themes, bundled.themes.slice(1));
    assert.deepEqual(JSON.parse(await readFile(personal, 'utf8')).themes, savedThemes.themes.filter(t => t.id !== theme));
    // Windows applies the new palette after capturing the old frame.
    await page.waitForSelector('html:not([data-custom-theme])');
    assert.equal(await page.getAttribute('html', 'data-custom-theme'), null);
    assert.ok(await page.isChecked('.system-card input'));
    await page.click('#close-theme-manager');
    await page.click('#close-themes');
    await restart();
    await openPicker(page);
    await checkOriginalData();
    assert.ok(await page.isChecked('.system-card input'));
    assert.equal(await page.locator('#theme-grid input').count(), pairCount + catalog.themes.length - 1);
    assert.equal(await page.locator('#theme-grid .theme-variant:visible').count(), pairCount - 1);
    assert.equal(await page.locator('#theme-grid input[value="' + bundled.themes[1].id + '"]').count(), 1);
    await page.click('#manage-themes');
    const retained = page.locator('#installed-themes input');
    assert.deepEqual(await retained.evaluateAll(list => list.map(item => item.value)),
      managerIds(installed.slice(1).filter(item => item.id !== theme)));
    if (browser) {
      for (const check of await retained.all()) await check.check();
      await page.click('#remove-themes');
      await page.click('#confirm-theme-removal');
      await page.waitForSelector('#manager-status:has-text("Removed ' + (installed.length - 2) + ' themes")');
    }
    await page.click('#close-theme-manager');
    await page.click('#close-themes');
    if (browser) {
      await page.reload();
      await openPicker(page);
      await page.waitForSelector('#theme-empty');
      for (const path of [jam, personal]) {
        const cleared = JSON.parse(await readFile(path, 'utf8'));
        assert.deepEqual(cleared.themes, []);
        assert.equal(cleared.Source, 'https://github.com/JramJAM');
      }
      assert.equal(await page.locator('#theme-grid input').count(), 0);
      await checkOriginalData();
      await page.click('#close-themes');
      // Simulate profiles that used a standard mode before the palette replacement.
      for (const mode of ['light', 'dark', 'system']) {
        await page.evaluate(value => {
          localStorage.removeItem('prompt-library.appearance.v3');
          localStorage.removeItem('prompt-library.appearance.v2');
          localStorage.setItem('prompt-library.appearance', value);
        }, mode);
        await page.reload();
        await page.waitForSelector('#themes-button:enabled');
        assert.equal(await page.getAttribute('html', 'data-theme'), mode === 'system' ? null : mode);
        assert.equal(await page.evaluate(() => localStorage.getItem('prompt-library.appearance')), mode);
      }
      await page.evaluate(id => {
        localStorage.setItem('prompt-library.appearance', id);
        localStorage.setItem('prompt-library.appearance.v3', 'theme:retired-theme');
      }, legacy.id);
      await page.reload();
      await page.waitForSelector('.document-title');
      await openPicker(page);
      await page.waitForSelector('#theme-status:has-text("Saved theme unavailable")');
      await checkOriginalData();
      assert.equal(await page.locator('html').getAttribute('data-custom-theme'), null);
      for (const colorScheme of ['dark', 'light']) {
        await page.emulateMedia({ colorScheme });
        await page.waitForFunction(target => document.querySelector('#theme-toggle').dataset.target === target,
          colorScheme === 'dark' ? 'light' : 'dark');
      }
      await page.click('#close-themes');
    }
    const toggle = name => page.getByRole('button', { name, exact: true });
    await page.click('#new-document');
    const title = page.locator('#prompt-editor [name=title]');
    await title.fill('Preserve this edit');
    if (browser) {
      const closed = once(server, 'exit', { signal: AbortSignal.timeout(10000) });
      await toggle('Stop Server').click();
      await closed;
      await toggle('Reconnect').waitFor();
      await checkLicense(page);
      assert.equal(await title.inputValue(), 'Preserve this edit');
      server = spawn(process.execPath, [join(app, 'server.mjs')], { windowsHide: true,
        env: { ...env, PROMPT_LIBRARY_PORT: new URL(address).port }, stdio: 'ignore' });
      for (let i = 0; i < 50; i++) {
        if (await fetch(address + '/api/status').catch(() => false)) break;
        await delay(100);
      }
      await toggle('Reconnect').click();
      await toggle('Stop Server').waitFor();
      assert.equal(await title.inputValue(), 'Preserve this edit');
      const stopped = once(server, 'exit', { signal: AbortSignal.timeout(10000) });
      await toggle('Stop Server').click();
      await stopped;
    } else {
      const start = async () => {
        await toggle('Start Server').click();
        await toggle('Stop Server').waitFor();
        const url = (await toggle('Stop Server').getAttribute('title')).match(/http:\/\/127\.0\.0\.1:\d+\//)[0];
        const response = await fetch(url + 'api/library');
        assert.equal((await response.json()).prompts.length, 7);
        return url;
      };
      const url = await start();
      await toggle('Stop Server').click();
      await toggle('Start Server').waitFor();
      await assert.rejects(fetch(url));
      assert.equal(await title.inputValue(), 'Preserve this edit');
      assert.equal(await start(), url);
      await answer(page, false, true);
      await page.click('[data-action=cancel-editor]');
      const closed = desktopExit(client);
      await client.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
      assert.equal((await closed)[0], 0);
      client = null;
      assert.equal((await (await fetch(url + 'api/library')).json()).prompts.length, 7);
      await launch();
      await toggle('Stop Server').waitFor();
      assert.ok((await toggle('Stop Server').getAttribute('title')).includes(url));
      await toggle('Stop Server').click();
      await toggle('Start Server').waitFor();
      await assert.rejects(fetch(url));
      assert.equal(await start(), url);
      await toggle('Stop Server').click();
      await toggle('Start Server').waitFor();
      await assert.rejects(fetch(url));
    }
    const saved = JSON.parse(await readFile(join(dir, 'library.json')));
    assert.equal(saved.stories[0].steps.length, 3);
    assert.equal(saved.prompts.length, 7);
    assert.deepEqual(errors, []);
    console.log(mode + ' passed, including launch, editing, history, story, themes, reopen and shutdown.');
  } catch (error) {
    console.error(mode, errors, await page?.locator('body').innerText({ timeout: 1000 }).catch(() => 'Unavailable'));
    throw error;
  } finally {
    if (!browser) {
      // Stop the isolated server before waiting on Playwright's transport.
      if (client) await client.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.destroy()).catch(() => {});
      process.env.PROMPT_LIBRARY_DATA = dir;
      process.env.PROMPT_LIBRARY_PORT = '0';
      const { serverControl } = await import(pathToFileURL(join(app, 'server-control.mjs')));
      const result = await serverControl('stop');
      assert.equal(result.running, false, result.error);
    }
    if (client) await client.close().catch(() => {});
    if (server && server.exitCode === null) {
      server.kill();
      await Promise.race([once(server, 'exit'), delay(2000)]);
    }
    assert.equal(resolve(dir, '..'), resolve(tmpdir()));
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 250 });
    await assert.rejects(access(dir), { code: 'ENOENT' });
  }
}

if (!windows && process.argv.includes('--desktop-only')) {
  throw new Error('The Electron desktop test requires Windows. Use the Linux desktop checks instead.');
}
if (!process.argv.includes('--desktop-only')) await run('browser');
if (windows && !process.argv.includes('--browser-only')) await run('desktop');
