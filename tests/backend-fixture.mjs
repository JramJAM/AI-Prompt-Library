// SPDX-FileCopyrightText: 2026 JramJAM
// SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
import assert from 'node:assert/strict';
import { access, mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';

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
