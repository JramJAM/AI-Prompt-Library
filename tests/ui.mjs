// SPDX-FileCopyrightText: 2026 JramJAM
// SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
// Run with Playwright in a fresh profile against a private server.
import assert from 'node:assert/strict';
import { catalog, themeFile } from './themes.mjs';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, access, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const { chromium, _electron } = createRequire(import.meta.url)('playwright');
const root = resolve(import.meta.dirname, '..');
const app = join(root, 'src');
const desktop = join(app, 'desktop');
const executablePath = join(root, 'dist/windows/JAM AI Prompt Library/app/desktop/runtime/electron.exe');
const images = join(root, 'docs', 'screenshots');
const capture = process.argv.includes('--screenshots');
const windows = process.platform === 'win32';
const errors = [];

async function answer(page, browser, accept) {
  if (browser) page.once('dialog', dialog => accept ? dialog.accept() : dialog.dismiss());
  else {
    // Electron delegates confirm() to the OS, outside browser automation.
    await page.evaluate(value => { window.confirm = () => value; }, accept);
  }
}

async function exercise(page, browser, client) {
  const get = selector => page.locator(selector);
  const click = selector => get(selector).first().click();
  const action = name => click('[data-action="' + name + '"]');
  const submit = () => click('#form-dialog [type=submit]');
  const wait = selector => get(selector).first().waitFor();
  const openLibrary = async () => {
    await click('#sidebar-toggle');
    await wait('#sidebar [data-kind=all]');
  };
  const navigate = async kind => {
    await openLibrary();
    await click('#sidebar [data-kind=' + kind + ']');
    assert.equal(await get('#sidebar-toggle').getAttribute('aria-expanded'), 'false');
  };
  const popOut = async () => {
    const button = get('.sidebar-footer #sidebar-popout');
    assert.equal(await button.getAttribute('aria-label'), 'Pop out sidebar');
    const pop = await button.boundingBox();
    const move = await get('#sidebar-popout + #sidebar-position').boundingBox();
    assert.ok(pop.x + pop.width <= move.x && Math.abs(pop.y - move.y) < 2);
    const width = (await get('.collection').boundingBox()).width;
    const before = (await get('#detail').boundingBox()).width;
    const [child] = await Promise.all([page.context().waitForEvent('page', { timeout: 9000 }), button.press('Enter')]);
    child.setDefaultTimeout(9000);
    child.on('pageerror', error => errors.push(error.message));
    await child.locator('.collection #sidebar-popout[aria-label="Dock sidebar"]').waitFor();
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
  await wait('.prompt-card');
  assert.equal(await get('.prompt-card').count(), 6);
  await wait('#workspace.sidebars-right');
  assert.equal(await get('html').getAttribute('data-theme'), null);
  // Keep the actual system clipboard unchanged.
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: async text => { window.copied = text; } },
  }));
  await page.emulateMedia({ colorScheme: 'light' });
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
    for (const [toggle, group] of [['collection', 'all'], ['folders', 'folder'], ['categories', 'category']]) {
      const button = get('#' + toggle + '-toggle');
      await button.press('Enter');
      await wait('#sidebar [data-kind=' + group + ']');
      const kinds = await get('#sidebar [data-kind]:visible').evaluateAll(rows =>
        [...new Set(rows.map(row => row.dataset.kind))].sort());
      assert.deepEqual(kinds, group === 'all' ? ['all', 'favorite', 'pinned', 'trash'] : [group]);
      await page.keyboard.press('Escape');
      assert.equal(await button.getAttribute('aria-expanded'), 'false');
      assert.ok(await button.evaluate(el => document.activeElement === el));
    }
  }
  await shot('library');
  if (browser) {
    await get('#notification').waitFor({ state: 'hidden' });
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
  await child.locator('.prompt-card').press('Shift+F10');
  await child.evaluate(() => window.dispatchEvent(new Event('resize')));
  await child.getByRole('menuitem', { name: 'Move to folder…' }).click();
  await wait('#form-dialog[open]');
  await child.waitForSelector('.collection[inert]');
  await page.keyboard.press('Escape');
  await child.waitForSelector('.collection:not([inert])');
  await child.click('.prompt-card[data-id="thoughtful-editor"]');
  await wait('#detail .detail-title:has-text("Thoughtful editor")');
  await child.click('#folders-toggle');
  await child.waitForSelector('#sidebar [data-kind=folder]');
  await child.keyboard.press('Escape');
  await child.waitForSelector('#folders-toggle:focus');
  await page.keyboard.press('Control+k');
  await child.waitForSelector('#search:focus');
  await child.fill('#search', 'Research brief');
  await child.click('.prompt-card[data-id="research-brief"]');
  await wait('#detail .detail-title:has-text("Research brief")');
  await Promise.all([child.waitForEvent('close'), child.click('#sidebar-popout')]);
  await wait('#workspace.sidebars-right .prompt-card[data-id="research-brief"][aria-current=true]');
  assert.equal(await get('#search').inputValue(), 'Research brief');
  await click('#clear-search');
  await action('fill-copy');
  await get('.fill-value').fill('urban gardens');
  await shot('fill');
  await submit();
  await page.waitForFunction(() => window.copied?.includes('urban gardens'));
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
  await get('.text-editor').fill('List three plants for a sunny balcony.');
  await click('#tab-template');
  await get('.text-editor').fill('Draft a short gardening question.');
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
  assert.ok(Math.abs(await fontSize('.prompt-text') - body * 1.25) < 0.01);
  await zoom.selectOption('100%');
  console.log('Story zoom, mode switching and draft cancellation checked.');
  await click('#themes-button');
  await wait('#theme-empty');
  assert.equal(await get('#theme-grid input').count(), 0);
  assert.ok((await get('#themes-dialog').boundingBox()).height < 400);
  const manage = await get('#manage-themes').boundingBox();
  const done = await get('#close-themes').boundingBox();
  assert.ok(manage.x + manage.width < done.x && Math.abs(manage.y - done.y) < 2);
  await click('#manage-themes');
  assert.ok(await get('#remove-themes').isDisabled());
  const upload = files => get('#theme-files').setInputFiles(files);
  const feedback = text => wait('#manager-status:has-text("' + text + '")');
  const [first, second] = catalog.themes;
  await upload([themeFile(first), themeFile({ ...second, roles: {} }, 'broken.json')]);
  await feedback('No themes were added');
  assert.equal(await get('#theme-grid input').count(), 0);
  await page.evaluate(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'prompt-library.themes') {
        Storage.prototype.setItem = write;
        throw new DOMException('Storage full', 'QuotaExceededError');
      }
      write.call(this, key, value);
    };
  });
  await upload(themeFile(first));
  await feedback('Could not save themes');
  assert.equal(await get('#theme-grid input').count(), 0);
  const chooser = page.waitForEvent('filechooser');
  await click('#add-themes');
  await (await chooser).setFiles(themeFile(first));
  await feedback('Added 1 theme');
  await click('#close-theme-manager');
  await wait('#theme-grid input');
  await checkWidth('single theme');
  await click('#manage-themes');
  await upload(themeFile({ ...first, name: 'Duplicate' }));
  await feedback('already in your collection');
  await upload(themeFile());
  await feedback('Skipped duplicate');
  assert.equal(await get('#installed-themes input').count(), catalog.themes.length);
  await click('#close-theme-manager');
  await wait('#theme-grid input');
  assert.equal(await get('#themes-button').getAttribute('aria-label'), 'Color themes');
  const palette = await get('#themes-button').boundingBox();
  const toggleBox = await get('#theme-toggle').boundingBox();
  assert.equal(toggleBox.width, palette.width);
  assert.equal(toggleBox.height, palette.height);
  assert.equal(toggleBox.x - palette.x - palette.width, 6);
  const ids = await get('#theme-grid input').evaluateAll(r => r.map(i => i.value));
  assert.deepEqual(ids, catalog.themes.map(t => t.id));
  const cards = get('#theme-grid .theme-card');
  const previews = get('#theme-grid .theme-preview:visible');
  assert.equal(await previews.count(), ids.length);
  const details = await cards.evaluateAll(rows => rows.map(row => {
    const preview = row.querySelector('.theme-preview[aria-hidden=true]');
    return {
      name: row.querySelector('strong').textContent, mode: row.querySelector('small').textContent,
      description: row.querySelector('.theme-description').textContent,
      swatches: [...row.querySelectorAll('.theme-swatches span')].map(s => getComputedStyle(s).backgroundColor),
      palette: Object.fromEntries([...preview.style].filter(key => key.startsWith('--scheme-'))
        .map(key => [key, preview.style.getPropertyValue(key)])),
    };
  }));
  assert.deepEqual(details, catalog.themes.map(t => ({
    name: t.name, mode: t.appearance === 'dark' ? 'Dark' : 'Light', description: t.description,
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
  for (const [key, id] of [['ArrowDown', ids[0]], ['ArrowRight', ids[1]], ['ArrowLeft', ids[0]],
    ['ArrowDown', ids[columns]], ['ArrowUp', ids[0]], ['End', ids.at(-1)], ['Home', null]]) {
    await page.keyboard.press(key);
    assert.equal(await get('html').getAttribute('data-custom-theme'), id);
    assert.equal(await get('#themes-dialog input:checked:focus').inputValue(), id ?? 'system');
    assert.deepEqual(await selectedCards(), id ? [id] : []);
    assert.ok(await get('#themes-dialog').isVisible());
  }
  for (const theme of catalog.themes) {
    await click('#theme-grid input[value="' + theme.id + '"]');
    assert.equal(await get('html').getAttribute('data-custom-theme'), theme.id);
    assert.deepEqual(await selectedCards(), [theme.id]);
    assert.equal(await get('html').getAttribute('data-theme'), theme.appearance);
    const icon = theme.appearance === 'dark' ? 'moon' : 'sun';
    assert.ok(await get('#theme-toggle [data-icon="' + icon + '"] svg').isVisible());
    await checkWidth(theme.id);
  }
  await page.emulateMedia({ forcedColors: 'active' });
  await page.waitForFunction(() => !document.documentElement.dataset.customTheme);
  assert.equal(await previews.count(), 0);
  assert.deepEqual(await selectedCards(), [ids.at(-1)]);
  assert.ok(await get('#theme-toggle').isEnabled());
  assert.equal(await get('#theme-toggle').getAttribute('aria-label'), 'Use system default');
  await page.emulateMedia({ forcedColors: 'none' });
  await page.waitForFunction(() => !!document.documentElement.dataset.customTheme);
  assert.equal(await previews.count(), ids.length);
  await click('#close-themes');
  await wait('#themes-button:focus');
  // Electron compares custom themes with the native desktop, so release the earlier media override.
  if (!browser) await page.emulateMedia({ colorScheme: null });
  for (const current of ['light', 'dark']) {
    const choice = catalog.themes.find(t => t.appearance === current);
    await click('#themes-button');
    await click('#theme-grid input[value="' + choice.id + '"]');
    await page.keyboard.press('Escape');
    await wait('#themes-button:focus');
    const target = current === 'light' ? 'dark' : 'light';
    const button = get('#theme-toggle');
    assert.equal(await button.getAttribute('title'), 'Switch to ' + target + ' mode');
    await button.click();
    await page.waitForFunction(expected => !document.documentElement.dataset.customTheme &&
      document.querySelector('#theme-toggle').dataset.current === expected, target);
    assert.equal(await button.getAttribute('aria-label'), 'Switch to ' + current + ' mode');
    assert.ok(await button.locator(target === 'dark' ? '[data-icon="moon"]' : '[data-icon="sun"]').isVisible());
  }
  await page.emulateMedia({ forcedColors: 'active' });
  await wait('#theme-toggle[data-target=system]');
  await click('#theme-toggle');
  assert.equal(await get('html').getAttribute('data-theme'), null);
  await page.emulateMedia({ forcedColors: 'none' });
  await click('#themes-button');
  await click('.system-card input');
  await get('#theme-grid').evaluate(el => { el.scrollTop = 0; });
  await shot('themes');
  await click('#close-themes');
  await page.emulateMedia({ colorScheme: 'dark' });
  const toggle = get('#theme-toggle');
  await page.waitForFunction(() => document.querySelector('#theme-toggle').dataset.target === 'light');
  for (const [target, icon] of [['light', 'moon'], ['dark', 'sun']]) {
    assert.equal(await toggle.getAttribute('aria-label'), 'Switch to ' + target + ' mode');
    assert.equal(await toggle.getAttribute('title'), 'Switch to ' + target + ' mode');
    assert.ok(await toggle.locator('[data-icon="' + icon + '"] svg').isVisible());
    if (target === 'light') await toggle.press('Enter');
  }
  assert.equal(await get('html').getAttribute('data-theme'), 'light');
  await click('#theme-toggle');
  await page.waitForFunction(() => document.querySelector('#theme-toggle').dataset.target === 'light');
  // Electron's native system mode is independent of Playwright media emulation.
  if (browser) assert.equal(await get('html').getAttribute('data-theme'), null);
  await get('#theme-toggle').click({ modifiers: ['Shift'] });
  assert.equal(await get('html').getAttribute('data-theme'), null);
  await click('#sidebar-position');
  await wait('#workspace:not(.sidebars-right)');
  const sidebar = await popOut();
  await click('#mode-switch');
  await sidebar.waitForSelector('#story-controls [data-action=add-step]');
  assert.equal(await sidebar.locator('.outline-row').count(), 3);
  await click('#prompt-mode');
  await sidebar.waitForSelector('.prompt-card');
  await click('#themes-button');
  await click('#theme-grid input');
  await page.keyboard.press('Escape');
  await get('#themes-dialog').waitFor({ state: 'hidden' });
  await sidebar.waitForSelector('html[data-custom-theme="' + ids[0] + '"]');
  await sidebar.close();
  await wait('#workspace:not(.sidebars-right) #sidebar-popout');
  const list = await get('.collection').boundingBox();
  assert.ok(list.x + list.width <= (await get('#detail').boundingBox()).x + 1);
  const reopened = await popOut();
  await reopened.click('#new-prompt');
  await wait('#prompt-editor');
  const draftTitle = get('#prompt-editor [name=title]');
  await draftTitle.fill('Unsaved while detached');
  await Promise.all([reopened.waitForEvent('close'), reopened.click('#sidebar-popout')]);
  assert.equal(await draftTitle.inputValue(), 'Unsaved while detached');
  await draftTitle.fill('');
  await action('cancel-editor');
  if (browser) {
    await get('#import-file').setInputFiles({ name: 'damaged.json', mimeType: 'application/json',
      buffer: Buffer.from([123, 34, 255, 34, 58, 49, 125]) });
    await wait('#notification:has-text("valid UTF-8 JSON")');
    await page.route('**/api/library', route => route.abort());
    await click('#export');
    await wait('#notification:has-text("Could not reach")');
    await page.unroute('**/api/library');
    const pending = page.waitForEvent('download');
    await click('#export');
    const file = await (await pending).path();
    const backup = JSON.parse(await readFile(file));
    assert.equal(backup.prompts.length, 7);
    assert.equal(backup.stories.length, 1);
    await get('#import-file').setInputFiles(file);
    await click('[value=replace]');
    await submit();
    await wait('.dialog-error:has-text("Confirm replacement")');
    await click('[name=confirm]');
    await submit();
    await wait('#notification:has-text("Library imported")');
    await openLibrary();
    await action('new-category');
    await get('#form-dialog [name=name]').fill('Études');
    await get('[name=color][value=teal]').check();
    await submit();
    await wait('[data-kind=category]:has-text("Études")');
    await action('new-folder');
    await get('#form-dialog [name=name]').fill('Café notes');
    await submit();
    const folder = get('.folder-row:has-text("Café notes")');
    const brief = get('.prompt-card[data-id="research-brief"]');
    await brief.dragTo(folder);
    await wait('#notification:has-text("Prompt moved to Café notes")');
    await folder.locator('[data-kind=folder]').click();
    await wait('#collection-count:has-text("1 prompt")');
    await brief.click();
    await action('pin');
    await wait('[data-action=pin][aria-pressed=true]');
    await navigate('pinned');
    await brief.waitFor();
    await navigate('all');
    await get('#sort').selectOption('title');
    const titles = await get('.prompt-card .card-title').allTextContents();
    assert.deepEqual(titles.slice(0, 2), ['Research brief', 'Thoughtful editor']);
    assert.deepEqual(titles.slice(2), await page.evaluate(list => list.sort((a, b) => a.localeCompare(b)), titles.slice(2)));
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
    await get('html').evaluate(el => { el.style.fontSize = '125%'; });
    for (const width of [1280, 900, 480]) {
      await page.setViewportSize({ width, height: 720 });
      await checkWidth(width);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      assert.ok(await get('#search').evaluate(input => input.clientWidth >= 60));
      await click('#themes-button');
      await checkWidth('theme cards at ' + width);
      assert.ok(await cards.first().evaluate(card => card.clientWidth <= card.parentElement.clientWidth));
      await click('#close-themes');
    }
    await get('html').evaluate(el => { el.style.removeProperty('font-size'); });
    for (const width of [800, 960]) {
      await page.setViewportSize({ width, height: 720 });
      for (let side = 0; side < 2; side++) {
        const rows = await page.locator('.sidebar-footer button').evaluateAll(buttons =>
          buttons.map(button => button.getBoundingClientRect().top));
        assert.equal(new Set(rows).size, 1, 'Footer wraps at ' + width);
        await click('#sidebar-position');
      }
    }
    await page.setViewportSize({ width: 375, height: 660 });
    await get('#search').fill('nonexistent title');
    await click('#new-prompt');
    await action('cancel-editor');
    await wait('#prompt-list h2:has-text("No matches")');
    await click('#clear-search');
    await brief.click();
    await wait('.prompt-text mark');
    await checkWidth(375);
    await action('fill-copy');
    await wait('.fill-value');
    await page.keyboard.press('Escape');
    await click('#sidebar-toggle');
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
  return ids[0];
}

async function run(mode) {
  const browser = mode === 'browser';
  const dir = await mkdtemp(join(tmpdir(), 'JAM UI café '));
  const env = { ...process.env, PROMPT_LIBRARY_DATA: dir, PROMPT_LIBRARY_PORT: '0' };
  let client, server, page, address;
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
      page = client.pages()[0];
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
      const closed = once(client, 'close', { signal: AbortSignal.timeout(12000) });
      await client.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].destroy());
      await closed;
    }
    await launch();
  }
  try {
    if (browser) {
      server = spawn(process.execPath, [join(app, 'server.mjs')], { env, windowsHide: true, stdio: ['ignore','pipe','inherit'] });
      const [port] = await once(server.stdout, 'data', { signal: AbortSignal.timeout(10000) });
      address = 'http://127.0.0.1:' + String(port).trim();
    }
    await launch();
    await page.waitForSelector('#theme-toggle');
    const manual = await page.getAttribute('#theme-toggle', 'data-target');
    await page.click('#theme-toggle');
    await page.waitForSelector('html[data-theme="' + manual + '"]');
    await restart();
    await page.waitForSelector('#theme-toggle[data-current="' + manual + '"]');
    assert.equal(await page.getAttribute('html', 'data-theme'), manual);
    await page.click('#themes-button');
    await page.click('.system-card input');
    await page.click('#close-themes');
    if (browser) {
      for (const [legacy, expected] of [['125%', '125%'], ['70%', '100%']]) {
        await page.evaluate(value => localStorage.setItem('prompt-library.prompt-zoom', value), legacy);
        await page.reload();
        await page.waitForSelector('.prompt-card');
        assert.equal(await page.inputValue('#prompt-zoom'), expected);
      }
    }
    const theme = await exercise(page, browser, client);
    if (!browser) await client.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(880, 640));
    // Simulate interruption without accepting a native discard prompt.
    console.log('Reopening isolated profile.');
    await restart();
    await page.waitForSelector('#form-dialog[open]');
    assert.equal(await page.locator('html').getAttribute('data-custom-theme'), theme);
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
    await page.click('#themes-button');
    await page.click('#manage-themes');
    const checks = page.locator('#installed-themes input');
    await checks.first().check();
    await checks.nth(1).check();
    await answer(page, browser, false);
    await page.click('#remove-themes');
    assert.equal(await checks.count(), catalog.themes.length);
    await answer(page, browser, true);
    await page.click('#remove-themes');
    await page.waitForSelector('#manager-status:has-text("Removed 2 themes")');
    assert.equal(await checks.count(), catalog.themes.length - 2);
    assert.equal(await page.getAttribute('html', 'data-custom-theme'), null);
    assert.ok(await page.isChecked('.system-card input'));
    await page.click('#close-theme-manager');
    await page.click('#close-themes');
    await page.reload();
    await page.waitForSelector('.prompt-card');
    assert.equal(await page.locator('#theme-grid input').count(), catalog.themes.length - 2);
    if (browser) {
      await page.evaluate(() => {
        localStorage.setItem('prompt-library.appearance', 'retired-theme');
        localStorage.setItem('prompt-library.themes', '{');
      });
      await page.reload();
      await page.waitForSelector('.prompt-card');
      await page.click('#themes-button');
      await page.waitForSelector('#theme-status:has-text("Saved theme unavailable")');
      assert.equal(await page.locator('html').getAttribute('data-custom-theme'), null);
      for (const colorScheme of ['dark', 'light']) {
        await page.emulateMedia({ colorScheme });
        await page.waitForFunction(target => document.querySelector('#theme-toggle').dataset.target === target,
          colorScheme === 'dark' ? 'light' : 'dark');
      }
      await page.click('#close-themes');
    }
    const toggle = name => page.getByRole('button', { name, exact: true });
    await page.click('#new-prompt');
    const title = page.locator('#prompt-editor [name=title]');
    await title.fill('Preserve this edit');
    if (browser) {
      const closed = once(server, 'exit', { signal: AbortSignal.timeout(10000) });
      await toggle('Stop Server').click();
      await closed;
      await toggle('Reconnect').waitFor();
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
      // A detached Windows server can outlive Playwright's transport.
      // Wait for the actual desktop process to exit before probing HTTP.
      const closed = once(client.process(), 'exit', { signal: AbortSignal.timeout(10000) });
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
    if (client) {
      if (!browser) await client.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.destroy()).catch(() => {});
      await client.close().catch(() => {});
    }
    if (!browser) {
      // A failed assertion must not orphan the isolated desktop server.
      process.env.PROMPT_LIBRARY_DATA = dir;
      process.env.PROMPT_LIBRARY_PORT = '0';
      const { serverControl } = await import('../src/server-control.mjs');
      const result = await serverControl('stop');
      assert.equal(result.running, false, result.error);
    }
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
