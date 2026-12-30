// SPDX-FileCopyrightText: 2026 JramJAM
// SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
import assert from 'node:assert/strict';
import { access, copyFile, mkdir, mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';

export async function isolate(prefix) {
  const base = await realpath(tmpdir());
  const dir = await mkdtemp(join(base, prefix));
  async function cleanup() {
    const target = await realpath(dir);
    assert.equal(target, dir);
    assert.equal(dirname(target), base);
    assert.ok(basename(target).startsWith(prefix));
    await rm(target, { recursive: true, force: true, maxRetries: 5 });
    await assert.rejects(access(target), { code: 'ENOENT' });
  }
  return { dir, cleanup };
}

// Exercise the shipped asset path without giving a test access to modify the
// development catalog. Copy only application code, never a profile or runtime.
export async function copyApp(dir, source = resolve(import.meta.dirname, '../src'), platform = 'desktop') {
  const app = join(dir, 'app');
  const files = ['assets.mjs', 'http-server.mjs', 'library.mjs', 'server-control.mjs',
    'server.mjs', 'storage-worker.mjs', 'store.mjs'];
  const { assets } = await import('../src/assets.mjs');
  for (const [name] of assets.values()) files.push(join('public', name));
  const host = platform === 'linux'
    ? ['desktop.py', 'bridge.mjs', 'io.github.JramJAM.PromptLibrary.svg']
    : ['appearance.cjs', 'main.mjs', 'package.json', 'window-state.mjs'];
  for (const name of host) files.push(join(platform, name));
  await mkdir(app);
  for (const sub of ['assets', 'public', platform]) await mkdir(join(app, sub));
  for (const name of files) await copyFile(join(source, name), join(app, name));
  return app;
}
