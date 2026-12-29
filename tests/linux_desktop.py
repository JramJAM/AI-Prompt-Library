# SPDX-FileCopyrightText: 2026 JramJAM
# SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
"""Exercise GTK and its independent HTTP server with a synthetic library."""
import hashlib
import http.client
import json
import os
from pathlib import Path
import shutil
import socket
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
APP = Path(os.environ.get('JAM_TEST_APP', ROOT / 'src')).resolve()
COMMON = """
const get = selector => document.querySelector(selector);
const click = selector => get(selector).click();
const libraryAction = selector => {
  click('#library-more');
  if (!get(selector).getClientRects().length) throw Error('hidden library action ' + selector);
  click(selector);
};
async function wait(check, label) {
  for (let i=0; i<100; i++) {
    if (check()) return;
    await new Promise(resolve => setTimeout(resolve, 60));
  }
  throw Error(label);
}
function type(selector, text) {
  const input = get(selector);
  input.value = text;
  input.dispatchEvent(new Event('input', { bubbles:true }));
}
await wait(() => get('.prompt-card') && get('#themes-button:enabled'), 'startup');
const toggle = '#server-toggle';
const ready = label => wait(() => get(toggle).textContent === label && !get(toggle).disabled, label);
"""
EDIT = """
if (location.protocol !== 'library:' || !window.isSecureContext) throw Error('offline origin');
if ((await fetch('/data/library.json')).status !== 404) throw Error('private asset');
if ((await fetch('/api/server/start', {method:'POST'})).status !== 403) throw Error('start header');
await ready('Start Server');
click(toggle);
await ready('Stop Server');
if (!get('#workspace.sidebars-right')) throw Error('initial list position');
click('.prompt-card[data-id="research-brief"]');
if (get('.prompt-text mark')?.textContent !== '{{topic}}') throw Error('placeholder');
const work = '#prompt-list [data-kind=folder][data-id=work]';
if (get(work + ' .nav-count').innerText !== '4') throw Error('nested folder count');
click(work);
if (get('.prompt-card[data-id="research-brief"]')) throw Error('collapse folder');
click(work);
click('#prompt-list [data-kind=all]');
if (document.querySelectorAll('.prompt-card').length !== 6) throw Error('all prompts');
click('[data-action=show-tree]');
click('#new-prompt');
type('[name=title]', 'Café notes');
type('.text-editor', 'Which herbs like shade?');
click('#tab-template');
type('.text-editor', 'A gardening question');
click('#prompt-editor [type=submit]');
await wait(() => get('[data-action=edit-prompt]'), 'save prompt');
click('[data-action=favorite]');
await wait(() => get('[data-action=favorite][aria-pressed=true]'), 'favorite');
click('#mode-switch');
click('#new-prompt');
type('#form-dialog [name=title]', 'Spring');
click('#form-dialog [type=submit]');
await wait(() => get('[data-action=add-step]'), 'create story');
click('[data-action=add-step]');
type('[name=text]', 'The first seeds sprout.');
get('[name=text]').dispatchEvent(new KeyboardEvent('keydown', {ctrlKey:true, key:'Enter'}));
await wait(() => get('.story-step'), 'save step');
click('#prompt-mode');
libraryAction('#export');
await wait(() => get('#notification').innerText.includes('Export saved'), 'export');
libraryAction('#export');
await wait(() => get('#notification').innerText.includes('Could not save'), 'reject overwrite');
const data = new DataTransfer();
const snapshot = await (await fetch('/api/library')).text();
data.items.add(new File([snapshot], 'test.json', {type:'application/json'}));
get('#import-file').files = data.files;
get('#import-file').dispatchEvent(new Event('change'));
await wait(() => get('#form-dialog [value=merge]'), 'import');
click('#form-dialog [type=submit]');
await wait(() => get('#notification').innerText.includes('Library imported'), 'import confirmation');
libraryAction('#sidebar-position');
if (get('#workspace.sidebars-right')) throw Error('move list left');
click('#themes-button');
const cards = () => [...document.querySelectorAll('#theme-grid input')];
if (cards().length !== 13 || !get('.system-card input').checked) throw Error('initial themes');
const original = cards()[0].value;
click('#theme-grid .theme-variant');
const preview = cards()[0].value;
if (preview === original || document.documentElement.dataset.customTheme) throw Error('paired preview');
click('#theme-grid input');
if (document.documentElement.dataset.customTheme !== preview) throw Error('apply preview');
click('#close-themes');
click('#theme-toggle');
if (document.documentElement.dataset.customTheme !== original) throw Error('paired mode switch');
click('#themes-button');
click('.system-card input');
click('#manage-themes');
if (document.querySelectorAll('#installed-themes input').length !== 26) throw Error('initial variants');
const catalog = __TEST_CATALOG__;
const themes = new DataTransfer();
themes.items.add(new File([JSON.stringify(catalog)], 'themes.json', {type:'application/json'}));
get('#theme-files').files = themes.files;
get('#theme-files').dispatchEvent(new Event('change', {bubbles:true}));
await wait(() => cards().length === 13 + catalog.themes.length,
           'theme import');
click('#installed-themes input');
click('#export-themes');
await wait(() => get('#manager-status').textContent.includes('Export requested'), 'paired export');
click('#close-theme-manager');
for (let i = 0; i < cards().length; i++) {
  const input = cards()[i];
  const id = input.value;
  input.click();
  if (document.documentElement.dataset.customTheme !== id) throw Error('theme');
  if (document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)
    throw Error('theme overflow ' + input.value);
}
click('#theme-grid input[value="test-gold"]');
click('#close-themes');
if (document.documentElement.dataset.customTheme !== 'test-gold') throw Error('choose theme');
return 'ok';
"""
RECONNECT = """
await ready('Stop Server');
if (window.open(location.href, 'jam-library-sidebar')) throw Error('unexpected popup URL');
const stray = window.open('', 'unexpected');
await wait(() => !stray || stray.closed, 'unexpected popup name');
return 'ok';
"""
DETACH = """
const index = get('.collection');
const width = get('#detail').clientWidth;
click('#prompt-list [data-kind=all]');
libraryAction('#sidebar-popout');
await wait(() => index.ownerDocument !== document, 'detach sidebar');
const popup = index.ownerDocument.defaultView;
await wait(() => popup.document.visibilityState === 'visible' && popup.getComputedStyle(index).display === 'flex' &&
           popup.document.documentElement.dataset.customTheme === document.documentElement.dataset.customTheme &&
           get('#detail').clientWidth > width, 'styled sidebar and expanded detail');
if (window.open('', 'extra') || popup.open('', 'extra')) throw Error('extra popup');
popup.location.href = location.href;
index.querySelector('[data-id="research-brief"].prompt-card').click();
await wait(() => get('.prompt-text mark')?.textContent === '{{topic}}', 'detached selection');
if (popup.location.href !== 'about:blank') throw Error('sidebar navigation');
return 'ok';
"""
REDOCK = """
if (!get('#workspace:not(.sidebars-right) .prompt-card[data-id="research-brief"][aria-current=true]'))
  throw Error('restore selection on native close');
const button = get('#sidebar-popout');
libraryAction('#sidebar-popout');
await wait(() => button.ownerDocument !== document, 'reopen sidebar');
const popup = button.ownerDocument.defaultView;
popup.document.querySelector('#library-more').click();
button.click();
await wait(() => popup.closed && button.ownerDocument === document, 'dock button');
return 'ok';
"""
REOPEN = """
for (const label of ['Stop Server', 'Start Server', 'Stop Server']) {
  await ready(label);
  click(toggle);
}
await ready('Start Server');
await wait(() => get('#workspace:not(.sidebars-right)') &&
           document.documentElement.dataset.customTheme === 'test-gold', 'preferences');
click('#prompt-list [data-kind=all]');
if (!get('#prompt-list').innerText.includes('Café notes')) throw Error('saved entry');
click('#themes-button');
click('.system-card input');
click('#close-themes');
click('.prompt-card[data-id="research-brief"]');
return 'ok';
"""


def exercise(phase):
    sys.path.insert(0, str(APP / 'linux'))
    from desktop import Library, GLib, Gio, Gtk, read_bounds
    folder = Path(os.environ['PROMPT_LIBRARY_DATA'])
    backup = folder / 'export.json'
    # Simulate only file selection. The WebKit message, save and reply are real.
    class Picker:
        def __init__(self, **kwargs):
            name = kwargs['initial_name']
            assert name == 'Strawberry.json' or name.startswith('JAM Prompt Library ')
            self.path = folder / name if name == 'Strawberry.json' else backup

        def save(self, window, cancel, callback):
            GLib.idle_add(callback, self, None)

        def save_finish(self, task):
            return Gio.File.new_for_path(str(self.path))

    Gtk.FileDialog = Picker
    app = Library(shutil.which('node'))
    passed = False
    script = PHASES[phase]
    if phase == 'edit':
        catalog = subprocess.check_output([
            'node', '--input-type=module', '-e',
            "import { catalog } from './tests/themes.mjs'; console.log(JSON.stringify(catalog))"
        ], cwd=ROOT, text=True)
        script = script.replace('__TEST_CATALOG__', catalog.strip())

    def check_appearance(view, result):
        nonlocal passed
        try:
            assert view.call_async_javascript_function_finish(result).to_string() == 'ok'
        except Exception:
            passed = False
            app.quit()
            raise
        if not passed:
            passed = True
            app.preferences['high-contrast'].set_boolean('high-contrast', False)
            view.call_async_javascript_function(COMMON + """
              await wait(() => document.documentElement.dataset.customTheme &&
                !get('#theme-toggle').disabled, 'restore after high contrast');
              return 'ok';
            """, -1, None, None, None, None, check_appearance)
        else:
            app.window.close()

    def reopen_sidebar():
        if app.sidebar is not None:
            return True
        app.view.call_async_javascript_function(COMMON + REDOCK,
                                                -1, None, None, None, None, finish, 'redock')
        return False

    def finish(view, result, step=None):
        nonlocal passed
        try:
            assert view.call_async_javascript_function_finish(result).to_string() == 'ok'
            assert app.window.get_title() == 'JAM Prompt Library — Offline'
            if phase == 'reconnect' and step is None:
                # Give the actual sidebar click its own WebKit user activation.
                # The rejected popup can consume the previous one.
                view.call_async_javascript_function(COMMON + DETACH,
                                                    -1, None, None, None, None, finish, 'detach')
                return
            if step == 'detach':
                assert app.sidebar.get_visible() and app.sidebar.get_resizable()
                assert app.sidebar.get_title() == 'JAM Prompt Library — Sidebar'
                app.sidebar.close()
                GLib.timeout_add(50, reopen_sidebar)
                return
        except Exception:
            passed = False
            app.quit()
            raise
        if phase == 'edit' and {'color-scheme', 'high-contrast'} <= app.preferences.keys():
            # Only in the child with the in-memory settings backend.
            app.preferences['color-scheme'].set_string('color-scheme', 'prefer-dark')
            app.preferences['high-contrast'].set_boolean('high-contrast', True)
            view.call_async_javascript_function(COMMON + """
              const root = document.documentElement;
              await wait(() => root.dataset.systemScheme === 'dark' &&
                root.hasAttribute('data-high-contrast') && root.hasAttribute('data-opaque') &&
                !root.dataset.customTheme && !get('#theme-toggle').disabled &&
                get('#theme-toggle').title === 'Use system default', 'high contrast');
              return 'ok';
            """, -1, None, None, None, None, check_appearance)
        else:
            passed = True
            app.window.close()

    def start():
        if not getattr(app, 'view', None) or app.view.is_loading():
            return True
        print('GTK display:', app.window.get_display().__gtype__.name, flush=True)
        app.view.call_async_javascript_function(COMMON + script,
                                                -1, None, None, None, None, finish)
        return False

    def timeout():
        nonlocal passed
        passed = False
        app.quit()

    GLib.timeout_add(150, start)
    GLib.timeout_add_seconds(25, timeout)
    app.run([])
    assert passed and read_bounds(app.state) and app.sidebar is None
    damaged = folder / 'damaged-window'
    for raw in ('{', '[-1,10,true]', '[200,100,0]', '[]', 'null'):
        damaged.write_text(raw)
        assert read_bounds(damaged) is None and damaged.read_text() == raw
    export = folder / 'Strawberry.json'
    pair = json.loads(export.read_text())
    assert pair['Source'] == 'https://github.com/JramJAM'
    assert [t['appearance'] for t in pair['themes']] == ['light', 'dark']
    assert pair['themes'][0]['pairedThemeId'] == pair['themes'][1]['id']
    assert export.stat().st_mode & 0o077 == 0
    saved = json.loads(backup.read_text())
    assert saved['stories'][0]['steps'][0]['text'] == 'The first seeds sprout.'
    assert len(saved['prompts']) == 7 and backup.stat().st_mode & 0o077 == 0
    assert len(list((folder / 'backups').glob('before-import-*.json'))) == 1
    assert app.bridge.process.returncode == 0
    print('GTK desktop passed', phase, flush=True)


PHASES = {'edit': EDIT, 'reconnect': RECONNECT, 'reopen': REOPEN}


def check_server(port, instance, cleanup=False):
    connection = http.client.HTTPConnection('127.0.0.1', port, timeout=4)
    try:
        connection.request('GET', '/api/status')
        response = connection.getresponse()
        if response.status != 200 or json.loads(response.read(1024)).get('instance') != instance:
            raise RuntimeError('Unexpected server on the test port')
        # Only use the same verified connection, even if another process takes the port.
        connection.auto_open = False
        if cleanup:
            connection.request('POST', '/api/shutdown', json.dumps({'instance': instance}),
                               {'Content-Type': 'application/json', 'X-Prompt-Library': '1'})
            response = connection.getresponse()
            assert response.status == 200 and json.loads(response.read())['stopping']
        else:
            connection.request('GET', '/api/library')
            response = connection.getresponse()
            assert response.status == 200 and len(json.loads(response.read())['prompts']) == 7
    finally:
        connection.close()


if __name__ == '__main__':
    if len(sys.argv) == 1:
        with tempfile.TemporaryDirectory(prefix='JAM desktop café ') as tmp:
            with socket.socket() as probe:
                probe.bind(('127.0.0.1', 0))
                port = probe.getsockname()[1]
            # A WebKit graphics process can finish writing Mesa's shader cache
            # after GTK exits, racing removal of the disposable profile.
            env = dict(os.environ, HOME=tmp, MESA_SHADER_CACHE_DISABLE='true',
                       XDG_DATA_HOME=tmp + '/share', XDG_CONFIG_HOME=tmp + '/config',
                       XDG_CACHE_HOME=tmp + '/cache', XDG_STATE_HOME=tmp + '/state', GSETTINGS_BACKEND='memory',
                       PROMPT_LIBRARY_PORT=str(port), PROMPT_LIBRARY_DATA=tmp + '/data')
            env.pop('PROMPT_LIBRARY_DEV_SOURCE', None)
            instance = hashlib.sha256(f"{APP}\n{tmp}/data".encode()).hexdigest()
            try:
                for phase in PHASES:
                    subprocess.run([sys.executable, '-IB', __file__, phase], env=env, check=True, timeout=40)
                    if phase != 'reopen':
                        check_server(port, instance)
            finally:
                try:
                    check_server(port, instance, cleanup=True)
                except ConnectionRefusedError:
                    stopped = True
                else:
                    stopped = False
            assert stopped, 'The server was still running after Stop Server'
    elif (sys.argv[1] in PHASES and os.getenv('GSETTINGS_BACKEND') == 'memory'
          and Path.home().name.startswith('JAM desktop café ')
          and Path(os.environ['PROMPT_LIBRARY_DATA']) == Path.home() / 'data'):
        exercise(sys.argv[1])
    else:
        sys.exit('Run this test without arguments.')
