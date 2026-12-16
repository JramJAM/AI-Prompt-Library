import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { isolate } from './backend-fixture.mjs';

test('preparing a clean runtime refreshes source without touching local files', async () => {
  const { dir, cleanup } = await isolate('JAM prepare ');
  const root = resolve(import.meta.dirname, '..');
  try {
    for (const name of ['src', 'tools/prepare.mjs', 'App/public/modern-color-schemes.json', 'App/desktop/package.json'])
      await cp(join(root, name), join(dir, name), { recursive: true });
    const protectedFiles = ['App/data/library.json', 'App/desktop/runtime/example', 'App/data/desktop-profile/sample'];
    for (const name of protectedFiles) {
      await mkdir(resolve(dir, name, '..'), { recursive: true });
      await writeFile(join(dir, name), 'synthetic');
    }
    const prepare = () => execFileSync(process.execPath, ['tools/prepare.mjs'], { cwd: dir });
    prepare();
    await writeFile(join(dir, 'src/public/style.css'), '/* edited */');
    prepare();
    assert.equal(await readFile(join(dir, 'App/public/style.css'), 'utf8'), '/* edited */');
    for (const name of protectedFiles)
      assert.equal(await readFile(join(dir, name), 'utf8'), 'synthetic');
  } finally {
    await cleanup();
  }
});
