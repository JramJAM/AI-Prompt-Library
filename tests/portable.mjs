// SPDX-FileCopyrightText: 2026 JramJAM
// SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
// Explicit integration run. Build and open only disposable copies of reviewed code.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { constants, createReadStream } from 'node:fs';
import { access, copyFile, cp, mkdir, readFile, readdir, realpath, rename } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { catalog, themeFile } from './themes.mjs';
import '../src/public/palette.js';
import { checkLicense } from './license.mjs';
import { isolate } from './backend-fixture.mjs';

const { _electron } = createRequire(import.meta.url)('playwright');
const project = 'JAM Prompt Library';
const root = resolve(import.meta.dirname, '..');
const [baseline, reviewed, output, ...extra] = process.argv.slice(2);
assert.equal(extra.length, 0, 'Expected previous commit, optional reviewed commit and optional output directory.');
assert.match(baseline, /^[a-f0-9]{40}$/, 'Pass the full trusted previous revision for the upgrade test.');
if (reviewed) assert.match(reviewed, /^[a-f0-9]{40}$/);
const destination = output && await realpath(output);
if (destination) {
  assert.ok(reviewed, 'Only retain packages built from a reviewed commit.');
  const path = relative(await realpath(root), destination);
  assert.ok(isAbsolute(path) || path === '..' || path.startsWith('..' + sep), 'Choose a directory outside the checkout.');
  assert.deepEqual(await readdir(destination), [], 'Choose an empty output directory.');
}
const archive = process.env.PROMPT_LIBRARY_ELECTRON_ARCHIVE;
assert.ok(archive, 'Set PROMPT_LIBRARY_ELECTRON_ARCHIVE to the official Electron ZIP.');
const { dir, cleanup } = await isolate('JAM portabilité ');
const env = { ...process.env, PROMPT_LIBRARY_DATA: join(dir, 'synthetic'), PROMPT_LIBRARY_PORT: '0' };
delete env.PSModulePath;
const ps = (...args) => execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', ...args], {
  cwd: dir, windowsHide: true, encoding: 'utf8', timeout: 180000, env,
});
const old = join(dir, 'previous');
const appPath = path => join(path, path === old ? 'App' : 'app');
const dataPath = path => join(appPath(path), 'data');
const bytes = path => readFile(join(dataPath(path), 'library.json'));

async function checkPicker(page, themes) {
  await page.waitForSelector('#themes-dialog[open]');
  const pairs = themes.filter(t => t.appearance === 'light' && JamPalette.partner({ themes }, t)).length;
  assert.equal(await page.locator('#theme-grid input').count(), themes.length - pairs);
  assert.equal(await page.locator('#theme-grid .theme-variant:visible').count(), pairs);
  await page.click('#manage-themes');
  const sorted = [...themes].sort((a, b) => a.name.localeCompare(b.name) || b.appearance.localeCompare(a.appearance));
  assert.deepEqual(await page.locator('#installed-themes input').evaluateAll(list => list.map(el => el.value)),
    sorted.map(theme => theme.id));
  await page.click('#close-theme-manager');
}

async function checksum(file) {
  const hash = createHash('sha256');
  for await (const block of createReadStream(file)) hash.update(block);
  return hash.digest('hex');
}

async function launch(path) {
  env.PROMPT_LIBRARY_DATA = dataPath(path);
  env.JAM_TEST_COPY = path;
  // Only manage processes from this extraction's private runtime.
  const result = ps('-Command', `
    $ErrorActionPreference='Stop'
    $launcher = Join-Path $env:JAM_TEST_COPY 'JAM Prompt Library.exe'
    $runtime = Join-Path $env:JAM_TEST_COPY 'app/desktop/runtime/electron.exe'
    function Get-TestProcesses {
      Get-Process -Name electron -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $runtime }
    }
    # On an isolated desktop MainWindowHandle may point to an untitled Electron helper.
    # Count the actual application windows belonging to this extraction.
    Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
    function Get-TestWindows {
      $element = [System.Windows.Automation.AutomationElement]
      foreach ($process in Get-TestProcesses) {
        $match = [System.Windows.Automation.PropertyCondition]::new($element::ProcessIdProperty, $process.Id)
        $element::RootElement.FindAll([System.Windows.Automation.TreeScope]::Children, $match) |
          Where-Object { $_.Current.Name -like 'JAM Prompt Library*' }
      }
    }
    function Open-TestLibrary {
      $start = [Diagnostics.ProcessStartInfo]::new($launcher)
      $start.WorkingDirectory = $env:JAM_TEST_COPY
      $start.UseShellExecute = $false
      $process = [Diagnostics.Process]::Start($start)
      try {
        if (!$process.WaitForExit(10000) -or $process.ExitCode -ne 0) { throw 'Launcher did not finish.' }
      } finally { $process.Dispose() }
    }
    try {
      Open-TestLibrary
      for ($i = 0; $i -lt 100; $i++) {
        Start-Sleep -Milliseconds 150
        $window = Get-TestWindows
        if ($window -and (Test-Path (Join-Path $env:PROMPT_LIBRARY_DATA 'library.json'))) { break }
      }
      $main = Get-TestProcesses | Where-Object { $_.Id -eq $window.Current.ProcessId }
      if (!$window -or !$main.Responding) { throw 'Launcher did not open the application.' }
      Open-TestLibrary
      Start-Sleep -Milliseconds 1600
      $windows = @(Get-TestWindows)
      if ($windows.Count -ne 1 -or $windows[0].Current.ProcessId -ne $main.Id) { throw 'Single instance check failed.' }
      [void]$main.Handle
      $windows[0].GetCurrentPattern([System.Windows.Automation.WindowPattern]::Pattern).Close()
      if (!$main.WaitForExit(12000) -or $main.ExitCode -ne 0) { throw 'Window did not close normally.' }
      Write-Output 'launched and closed'
    } finally {
      for ($i = 0; $i -lt 20 -and (Get-TestProcesses); $i++) { Start-Sleep -Milliseconds 200 }
      Get-TestProcesses | Stop-Process -Force
    }`);
  assert.match(result, /launched and closed/);
  const bounds = JSON.parse(await readFile(join(dataPath(path), 'desktop-profile', 'window-state.json')));
  assert.ok(bounds.width > 0 && bounds.height > 0);
}

async function inspect(path, runtime, callback, { port = 0, libraryVisible } = {}) {
  const desktop = join(appPath(path), 'desktop');
  const client = await _electron.launch({ executablePath: runtime, args: [desktop],
    env: { ...env, PROMPT_LIBRARY_DATA: dataPath(path), PROMPT_LIBRARY_PORT: String(port) }, timeout: 20000 });
  const desktopProcess = client.process();
  try {
    const page = await client.firstWindow({ timeout: 15000 });
    page.setDefaultTimeout(10000);
    await page.waitForSelector('.prompt-card', { state: 'attached' });
    if (libraryVisible !== undefined) {
      assert.equal(await page.getAttribute('#library-toggle', 'aria-expanded'), String(libraryVisible));
      assert.equal(await page.locator('.prompt-card').first().isVisible(), libraryVisible);
    }
    if (await page.locator('#library-toggle[aria-expanded=false]').isVisible()) await page.click('#library-toggle');
    await page.waitForSelector('.prompt-card');
    await callback(page);
    // Check the process itself, independent of the automation transport.
    const closed = once(desktopProcess, 'exit', { signal: AbortSignal.timeout(45000) });
    await client.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
    assert.equal((await closed)[0], 0);
  } finally {
    if (desktopProcess.exitCode === null) {
      await client.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.destroy()).catch(() => {});
      await client.close().catch(() => {});
    }
  }
}

async function browserLaunch(path, previous, bundled = false) {
  const folder = appPath(path);
  const data = dataPath(path);
  const instance = createHash('sha256').update([folder, data].join('\n').toLowerCase()).digest('hex');
  const socket = createServer();
  socket.listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const port = socket.address().port;
  await new Promise(resolve => socket.close(resolve));
  const api = 'http://127.0.0.1:' + port + '/api/';
  const ours = async () => {
    try {
      const response = await fetch(api + 'status', { signal: AbortSignal.timeout(3000), redirect: 'error' });
      return (await response.json()).instance === instance;
    } catch { return false; }
  };
  let child, closed;
  let output = '';
  const options = {
    cwd: folder, windowsHide: true, windowsVerbatimArguments: true,
    env: { ...env, PROMPT_LIBRARY_DATA: data, PROMPT_LIBRARY_PORT: String(port) },
  };
  try {
    if (bundled) {
      // Start outside the package, without system Node or a data override.
      options.cwd = dir;
      delete options.env.PROMPT_LIBRARY_DATA;
      for (const key of Object.keys(options.env)) {
        if (key.toLowerCase() === 'path') options.env[key] = join(env.SystemRoot, 'System32');
      }
      child = spawn('cmd.exe', ['/d', '/c', 'call "' + join(path, 'JAM Prompt Library Server.bat') + '"'], options);
      closed = once(child, 'close');
      child.stdout.on('data', chunk => { output += chunk; });
      child.stderr.on('data', chunk => { output += chunk; });
      for (let i = 0; i < 100 && child.exitCode === null && !await ours(); i++) await delay(100);
      assert.equal(child.exitCode, null, output);
    } else {
      execFileSync('cmd.exe', ['/d', '/c', 'call "Start JAM Prompt Library.cmd" -NoBrowser'], {
        ...options, timeout: 30000,
      });
    }
    assert.ok(await ours());
    const response = await fetch(api + 'library', { signal: AbortSignal.timeout(5000) });
    assert.deepEqual(await response.json(), JSON.parse(previous));
    if (bundled) {
      const runtime = join(folder, 'desktop', 'runtime', 'electron.exe');
      const stop = page => page.getByRole('button', { name: 'Stop Server', exact: true });
      const start = page => page.getByRole('button', { name: 'Start Server', exact: true });
      await inspect(path, runtime, page => stop(page).waitFor(), { port });
      assert.ok(await ours(), 'Closing the desktop must leave a standalone server running');
      await inspect(path, runtime, async page => {
        await stop(page).click();
        await start(page).waitFor();
        assert.equal(await ours(), false);
        await start(page).click();
        await stop(page).waitFor();
        assert.ok(await ours());
      }, { port });
      assert.ok(await ours(), 'The desktop-started server must survive window and app exit');
      assert.deepEqual(await (await fetch(api + 'library')).json(), JSON.parse(previous));
      await inspect(path, runtime, async page => {
        await stop(page).click();
        await start(page).waitFor();
        assert.equal(await ours(), false);
      }, { port });
    }
  } finally {
    try {
      if (await ours()) {
        const stop = await fetch(api + 'shutdown', { method: 'POST', body: '{}', signal: AbortSignal.timeout(5000),
          headers: { 'Content-Type': 'application/json', 'X-Prompt-Library': '1' } });
        assert.equal((await stop.json()).stopping, true);
        assert.equal(await ours(), false);
      }
      if (child) {
        const result = await Promise.race([closed, delay(10000, null, { ref: false })]);
        assert.deepEqual(result, [0, null], output);
      }
    } finally {
      if (child?.pid && child.exitCode === null) {
        execFileSync('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true });
        await closed;
      }
    }
  }
  if (bundled) {
    assert.ok(output.includes(new URL(api).origin), output);
    assert.match(output, /Ctrl\s*\+\s*C/i);
  }
}

try {
  const revision = reviewed ? ['-ReviewedHead', reviewed] : ['-WorkingTree'];
  ps('-File', join(root, 'tools/Build-Portable.ps1'), ...revision, '-OutputDirectory', dir, '-ElectronArchive', resolve(archive));
  const [zip] = await readdir(dir);
  assert.match(zip, /^JAM Prompt Library-\d{8}\.zip$/);
  const digest = await checksum(join(dir, zip));
  console.log(zip, 'SHA-256', digest);
  const migrated = execFileSync('git', ['ls-tree', baseline, 'src/assets.mjs'], { cwd: root }).length > 0;
  const sourceOnly = execFileSync('git', ['ls-tree', baseline, 'src/desktop/package.json'], { cwd: root }).length > 0;
  const inputs = sourceOnly ? ['src'] : migrated ? ['App', 'src', 'tools/prepare.mjs'] : ['App'];
  execFileSync('git', ['archive', '--format=zip', '--output=' + join(dir, 'previous.zip'), baseline, '--', ...inputs],
    { cwd: root, windowsHide: true });
  ps('-Command', `$ErrorActionPreference='Stop'
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [IO.Compression.ZipFile]::ExtractToDirectory((Resolve-Path '${zip}').Path, (Join-Path $PWD 'extract'))
    [IO.Compression.ZipFile]::ExtractToDirectory((Resolve-Path 'previous.zip').Path, (Join-Path $PWD 'previous'))`);
  const fresh = join(dir, 'extract', project);
  const moved = join(dir, 'moved é', project);
  if (sourceOnly) {
    await rename(join(old, 'src'), join(old, 'App'));
    // Mirror the package layout when the upgrade fixture uses separate files.
    if (execFileSync('git', ['ls-tree', baseline, 'src/assets/JAM Themes.json.in'], { cwd: root }).length) {
      const jam = join(appPath(old), 'assets', 'JAM Themes.json');
      await rename(jam + '.in', jam);
    }
  } else if (migrated) execFileSync(process.execPath, ['tools/prepare.mjs'], { cwd: old, env });
  assert.deepEqual((await readdir(fresh)).sort(), ['JAM Prompt Library Server.bat', 'JAM Prompt Library.exe', 'app']);
  await assert.rejects(access(dataPath(fresh)), { code: 'ENOENT' });
  const manual = await readFile(join(fresh, 'app', 'README.md'), 'utf8');
  for (const name of ['JAM Themes.json', 'JAM Themes.json.in']) {
    await assert.rejects(access(join(appPath(fresh), 'assets', name)), { code: 'ENOENT' });
  }
  assert.deepEqual(await readFile(join(fresh, 'app', 'LICENSE')), await readFile(join(root, 'LICENSE')));
  if (reviewed) assert.ok(manual.includes('https://github.com/JramJAM/Prompt-Library/archive/' + reviewed + '.zip'));
  for (const [, image] of manual.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)) {
    assert.equal((await readFile(join(fresh, 'app', image))).toString('ascii', 1, 4), 'PNG');
  }
  await launch(fresh);
  assert.equal(JSON.parse(await bytes(fresh)).prompts.length, 6);
  console.log('Clean launch, default library, single instance and shutdown passed.');
  await mkdir(join(dir, 'moved é'));
  // Windows may briefly retain handles after the last Electron process exits.
  for (let attempt = 0; ; attempt++) {
    try {
      await rename(fresh, moved);
      break;
    } catch (error) {
      if (error.code !== 'EPERM' || attempt >= 20) throw error;
      await delay(250);
    }
  }
  await launch(moved);
  const runtime = join(moved, 'app', 'desktop', 'runtime', 'electron.exe');
  await inspect(moved, runtime, async page => {
    await page.click('#themes-button');
    await checkPicker(page, []);
    assert.ok(await page.isChecked('.system-card input'));
    await page.click('#close-themes');
    await assert.rejects(access(join(appPath(moved), 'assets', 'JAM Themes.json')), { code: 'ENOENT' });
    await assert.rejects(access(join(dataPath(moved), 'User Themes.json')), { code: 'ENOENT' });
  }, { libraryVisible: false });
  await inspect(moved, runtime, async page => {
    await page.click('#library-toggle');
    await page.waitForSelector('.prompt-card', { state: 'hidden' });
  }, { libraryVisible: true });
  await inspect(moved, runtime, async page => {
    assert.equal(await page.getAttribute('html', 'data-custom-theme'), null);
    assert.equal(await page.getAttribute('html', 'data-theme'), null);
  }, { libraryVisible: false });
  console.log('System Default without a catalog and both Library states across restarts passed.');
  const oldSettings = page => page.evaluate(() => [
    localStorage.getItem('prompt-library.appearance'), localStorage.getItem('prompt-library.themes'),
  ]);
  let theme, previousSettings, currentFormat, indexOnRight;
  await inspect(old, runtime, async page => {
    // Older upgrade fixtures expose the position button directly.
    if (await page.locator('#library-more').count()) await page.click('#library-more');
    await page.click('#sidebar-position');
    indexOnRight = await page.locator('#workspace').evaluate(el => el.classList.contains('sidebars-right'));
    await page.click('#themes-button');
    const imported = await page.locator('#manage-themes').count() > 0;
    if (imported) {
      await page.click('#manage-themes');
      await page.setInputFiles('#theme-files', themeFile());
      await page.waitForSelector('#installed-themes input[value="test-blue"]');
      await page.click('#close-theme-manager');
    }
    const choice = imported ? page.locator('#theme-grid input[value="test-blue"]') : page.locator('#theme-grid input').first();
    theme = await choice.getAttribute('value');
    await choice.click();
    await page.click('#close-themes');
    previousSettings = await oldSettings(page);
    currentFormat = await page.evaluate(() => localStorage.getItem('prompt-library.appearance.v3')) === 'theme:' + theme;
    await page.click('[data-action=edit-prompt]');
    await page.fill('#edit-panel textarea', 'Synthetic upgrade check');
    await page.click('#prompt-editor [type=submit]');
    await page.waitForSelector('.prompt-text:has-text("Synthetic upgrade check")');
    await page.click('#mode-switch');
    await page.click('#new-prompt');
    await page.fill('#form-dialog [name=title]', 'Upgrade story');
    await page.click('#form-dialog [type=submit]');
    await page.waitForSelector('[data-action=add-step]');
  });
  const previous = await bytes(old);
  assert.equal(JSON.parse(previous).prompts[0].prompt.length, 2);
  await rename(dataPath(moved), join(dir, 'clean-defaults'));
  await cp(dataPath(old), dataPath(moved), { recursive: true, force: false, errorOnExist: true });
  await launch(moved);
  await inspect(moved, runtime, async page => {
    await checkLicense(page);
    await page.waitForSelector(indexOnRight ? '#workspace.sidebars-right' : '#workspace:not(.sidebars-right)');
    await page.waitForSelector('#prompt-list [data-kind=folder][data-id=work][aria-expanded=true]');
    await page.click('#themes-button');
    await page.waitForSelector('#themes-dialog[open]');
    assert.deepEqual(await oldSettings(page), previousSettings);
    assert.equal(await page.getAttribute('html', 'data-custom-theme'), currentFormat ? theme : null);
    assert.equal(await page.isChecked('.system-card input'), !currentFormat);
    await checkPicker(page, currentFormat ? catalog.themes : []);
    if (!currentFormat) await assert.rejects(access(join(dataPath(moved), 'User Themes.json')), { code: 'ENOENT' });
    await page.click('#close-themes');
    assert.equal(await page.textContent('.prompt-text'), 'Synthetic upgrade check');
    await page.click('[data-action=history]');
    assert.equal(await page.locator('.revision').count(), 2);
    await page.click('[data-action=close-history]');
    await page.click('#mode-switch');
    await page.waitForSelector('#story-controls h2:has-text("Upgrade story")');
  });
  await browserLaunch(moved, previous, true);
  console.log('Bundled server address, stop instructions, shared desktop library and shutdown passed.');
  await browserLaunch(moved, previous);
  assert.deepEqual(await bytes(moved), previous);
  assert.deepEqual(await bytes(old), previous);
  console.log('Moved launcher, upgrade, profile preferences, prompt history and story passed. Library bytes unchanged.');
  if (destination) {
    const retained = join(destination, zip);
    await copyFile(join(dir, zip), retained, constants.COPYFILE_EXCL);
    assert.equal(await checksum(retained), digest);
    console.log('Retained the tested ZIP and verified its checksum.');
  }
} finally {
  await cleanup();
  console.log('Temporary package, applications and profiles removed.');
}
