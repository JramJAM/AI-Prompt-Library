// SPDX-FileCopyrightText: 2026 JramJAM
// SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

async function gap(page) {
  const mark = await page.locator('.brand-mark').boundingBox();
  const link = await page.locator('.brand').boundingBox();
  const bar = await page.locator('.topbar').boundingBox();
  const modes = await page.locator('.modes').boundingBox();
  const x = mark.x + mark.width / 2;
  const start = link.y + link.height;
  const end = modes.x < x + 4 ? modes.y : bar.y + bar.height - 1;
  const y = Math.min(mark.y + mark.height + 8, (start + end) / 2);
  assert.equal(await page.evaluate(([x, y]) => document.elementFromPoint(x, y).className, [x, y]), 'topbar');
  return [x, y];
}

export async function checkLicense(page, close = 'Escape') {
  const [x, y] = await gap(page);
  await page.keyboard.down('Shift');
  await page.mouse.click(x, y);
  await page.keyboard.up('Shift');
  const dialog = page.getByRole('dialog', { name: 'JAM AI Prompt Library — License' });
  await dialog.waitFor();
  assert.equal(await page.locator('dialog:modal').count(), 1);
  assert.equal(await dialog.locator('#license-text').textContent(), await readFile(new URL('../LICENSE', import.meta.url), 'utf8'));
  assert.ok(await dialog.evaluate(el => {
    const r = el.getBoundingClientRect();
    const body = el.querySelector('.license-body');
    return Math.abs(r.x * 2 + r.width - innerWidth) < 2 && Math.abs(r.y * 2 + r.height - innerHeight) < 2 &&
      getComputedStyle(el).resize === 'both' && !body.isContentEditable && body.scrollTop === 0 &&
      body.scrollHeight > body.clientHeight && body.scrollWidth <= body.clientWidth;
  }));
  await dialog.locator('.license-body').evaluate(el => { el.scrollTop = el.scrollHeight; });
  if (close === 'Escape') await page.keyboard.press('Escape');
  else await dialog.getByRole('button', { name: close, exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
}

export async function checkMainWindow(page, browser) {
  const [x, y] = await gap(page);
  const { mouse, keyboard } = page;
  const closed = async () => assert.equal(await page.locator('dialog[open]').count(), 0);
  await mouse.click(x, y);
  await closed();
  await keyboard.down('Shift');
  await mouse.click(x + 5, y);
  await mouse.click(x, y, { button: 'middle' });
  await closed();
  for (const key of ['Control', 'Alt', 'Meta']) {
    await keyboard.down(key);
    await mouse.click(x, y);
    await keyboard.up(key);
    await closed();
  }
  for (const interrupt of [
    async () => { await mouse.move(x + 12, y); await mouse.move(x, y); },
    async () => mouse.move(x + 3.5, y),
    async () => { await keyboard.up('Shift'); await keyboard.down('Shift'); },
    async () => { await keyboard.down('Control'); await keyboard.up('Control'); },
    async () => page.evaluate(() => window.dispatchEvent(new Event('blur'))),
    async () => page.evaluate(() => document.querySelector('.topbar').dispatchEvent(new PointerEvent('pointercancel'))),
    async () => page.evaluate(() => document.querySelector('.topbar').dispatchEvent(new PointerEvent('lostpointercapture'))),
  ]) {
    await mouse.move(x, y);
    await mouse.down();
    await interrupt();
    await mouse.up();
    await closed();
  }
  await keyboard.up('Shift');
  await checkLicense(page);
  await checkLicense(page, 'Close');
  if (browser) {
    const size = page.viewportSize();
    for (const width of [900, 450, 360, 320]) {
      await page.setViewportSize({ width, height: 410 });
      await checkLicense(page, 'Close license');
    }
    await page.setViewportSize(size);
  }
}
