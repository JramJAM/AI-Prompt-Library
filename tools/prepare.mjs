// Refresh only the generated application files. Never walk or remove App/data.
import { readFileSync, realpathSync, existsSync, mkdirSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { assets } from '../src/assets.mjs';

const root = realpathSync(resolve(import.meta.dirname, '..'));
const runtime = [
  'Start AI Prompt Library.ps1', 'ThirdParty.md', 'assets.mjs', 'server.mjs',
  'library.mjs', 'store.mjs', 'storage-worker.mjs', 'desktop/Launcher.cs',
  'desktop/appearance.cjs', 'desktop/main.mjs', 'desktop/window-state.mjs',
  'linux/bridge.mjs', 'linux/desktop.py', 'linux/io.github.JramJAM.PromptLibrary.svg',
  ...Array.from(assets.values(), ([name]) => 'public/' + name).filter(name => !name.endsWith('.json')),
];

function refresh(name) {
  if (!/^(?:(?:desktop|linux|public)\/)?[\w .-]+\.(?:mjs|cjs|js|css|html|svg|py|cs|ps1|md)$/.test(name))
    throw new Error('Unexpected application path');
  const source = join(root, 'src', name);
  const target = join(root, 'App', name);
  if (realpathSync(source) !== source) throw new Error('Unexpected source link: ' + name);
  const bytes = readFileSync(source);
  const folder = dirname(target);
  if (realpathSync(join(root, 'App')) !== join(root, 'App')) throw new Error('Unexpected App link');
  mkdirSync(folder, { recursive: true });
  if (realpathSync(folder) !== folder || (existsSync(target) && realpathSync(target) !== target))
    throw new Error('Unexpected output link: ' + name);
  if (existsSync(target) && readFileSync(target).equals(bytes)) return;
  const temp = target + '.' + randomUUID() + '.tmp';
  try {
    writeFileSync(temp, bytes, { flag: 'wx' });
    renameSync(temp, target);
  } finally {
    if (existsSync(temp)) unlinkSync(temp);
  }
}

for (const name of runtime) refresh(name);
console.log('Prepared ' + runtime.length + ' application files.');
