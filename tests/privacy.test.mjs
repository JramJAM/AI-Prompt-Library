// SPDX-FileCopyrightText: 2026 JramJAM
// SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { isolate } from './backend-fixture.mjs';
import { newLibrary } from '../src/library.mjs';

test('privacy check scans binary and text objects without losing text near Unicode noncharacters',
  { skip: process.platform !== 'win32' }, async () => {
    const { dir, cleanup } = await isolate('JAM privacy ');
    const root = resolve(import.meta.dirname, '..');
    const data = join(dir, 'fixture');
    const env = { ...process.env, LOCALAPPDATA: dir, PROMPT_LIBRARY_DATA: data };
    // Keep synthetic Git objects and identity entirely outside the project.
    for (const key of Object.keys(env)) if (/^GIT_/i.test(key)) delete env[key];
    const run = (args, input, cwd = dir) => execFileSync('git', args, { cwd, input, env, windowsHide: true });
    const hash = bytes => run(['hash-object', '-w', '--stdin'], bytes).toString().trim();
    const guard = join(root, 'tools/Check-LibraryPrivacy.ps1');
    const marker = 'Synthetic phrase reserved for checking private text';
    try {
      run(['init', '--quiet']);
      const seed = '0b312e965ead1fd54669d1ca18ef1d4a9a2e334d';
      assert.equal(hash(run(['cat-file', 'blob', seed], undefined, root)), seed);
      const sample = newLibrary();
      sample.prompts[0].prompt.push({ text: marker, createdAt: new Date().toISOString() });
      await mkdir(data);
      await writeFile(join(data, 'library.json'), JSON.stringify(sample));
      function check(contents, blocked) {
        const blob = hash(contents);
        const tree = run(['mktree'], '100644 blob ' + blob + '\tfixture.dat\n').toString().trim();
        const commit = run(['-c', 'user.name=Fixture', '-c', 'user.email=fixture@users.noreply.github.com',
          'commit-tree', tree, '-m', 'Isolated privacy fixture']).toString().trim();
        const result = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File',
          guard, '-Head', commit], { cwd: dir, env, encoding: 'utf8', windowsHide: true, timeout: 20000 });
        assert.equal(result.status, blocked ? 1 : 0);
        if (blocked) assert.match(result.stderr, blocked);
        assert.ok(!(result.stdout + result.stderr).includes(marker));
      }
      // A reused historical path is still an ignored export at any new commit.
      await mkdir(join(dir, 'src/public'), { recursive: true });
      await writeFile(join(dir, 'src/public/modern-color-schemes.json'), '{}');
      run(['add', '--', 'src/public/modern-color-schemes.json']);
      await writeFile(join(dir, '.gitignore'), '*.json\n');
      const tree = run(['write-tree']).toString().trim();
      const revision = run(['-c', 'user.name=Fixture', '-c', 'user.email=fixture@users.noreply.github.com',
        'commit-tree', tree, '-m', 'Reused catalog path']).toString().trim();
      const rejected = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File',
        guard, '-Head', revision], { cwd: dir, env, encoding: 'utf8', windowsHide: true, timeout: 20000 });
      assert.equal(rejected.status, 1);
      assert.match(rejected.stderr, /ignored file/);
      check(await readFile(join(root, 'docs/screenshots/library.png')));
      const special = String.fromCodePoint(0xfdee, 0xffff, 0x1fffe, 0x10ffff);
      check('Ordinary text' + special + 'Other text');
      check(special + marker + special, /matches saved prompt/);
      check(JSON.stringify(sample), /library or export/);
      const profile = join(dir, 'JAM AI Prompt Library', 'Development');
      await mkdir(profile, { recursive: true });
      await writeFile(join(profile, 'library.json'), JSON.stringify(sample));
      delete env.PROMPT_LIBRARY_DATA;
      check(marker, /matches saved prompt/);
      const portable = join(dir, 'dist', 'windows', 'JAM Prompt Library', 'app', 'data');
      await mkdir(portable, { recursive: true });
      const portableMarker = 'Synthetic private text from the renamed portable folder';
      sample.prompts[0].prompt.push({ text: portableMarker, createdAt: new Date().toISOString() });
      await writeFile(join(portable, 'library.json'), JSON.stringify(sample));
      check(portableMarker, /matches saved prompt/);
    } finally { await cleanup(); }
  });
