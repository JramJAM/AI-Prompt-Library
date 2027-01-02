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
BUNDLED = json.loads(subprocess.check_output([
    'node', '--input-type=module', '-e',
    "import { pairedCatalog } from './tests/themes.mjs'; console.log(JSON.stringify(pairedCatalog))"
], cwd=ROOT, text=True))
# Split Strawberry between the two sources to exercise cross-file pairing and every export path.
DEFAULTS = BUNDLED['themes'][:1] + BUNDLED['themes'][2:]
PERSONAL_DARK = BUNDLED['themes'][1]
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
const libraryOpen = get('#library-toggle').getAttribute('aria-expanded') === 'true';
if (!libraryOpen) click('#library-toggle');
const toggle = '#server-toggle';
const ready = label => wait(() => get(toggle).textContent === label && !get(toggle).disabled, label);
"""
EDIT = """
if (libraryOpen) throw Error("Library should start closed");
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
await wait(() => get('#themes-dialog').open, 'open refreshed picker');
const cards = () => [...document.querySelectorAll('#theme-grid input')];
const defaults = __DEFAULTS__;
const initialCards = cards().length;
if (initialCards !== (defaults.length + 1) / 2 || !get('.system-card input').checked) throw Error('initial themes');
if (!get('.theme-preview').textContent.includes('Travel journal')) throw Error('Prompt Library sample');
const original = cards()[0].value;
const transitioning = () => document.documentElement.classList.contains('appearance-transition');
click('#theme-grid .theme-variant');
const preview = cards()[0].value;
if (preview === original || document.documentElement.dataset.customTheme || transitioning())
  throw Error('paired preview');
click('#theme-grid input');
if (document.documentElement.dataset.customTheme !== preview) throw Error('apply preview');
if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const style = getComputedStyle(document.body);
  if (!transitioning() || !style.transitionDuration.split(', ').every(value => value === '0.2s') ||
      !style.transitionTimingFunction.split(', ').every(value => value === 'ease-out'))
    throw Error('GTK appearance timing ' + style.transition);
  await wait(() => !transitioning(), 'finish appearance transition');
}
click('#close-themes');
click('#theme-toggle');
if (document.documentElement.dataset.customTheme !== original) throw Error('paired mode switch');
click('#themes-button');
await wait(() => get('#themes-dialog').open, 'open refreshed picker');
click('.system-card input');
click('#manage-themes');
if (document.querySelectorAll('#installed-themes input').length !== defaults.length) throw Error('initial variants');
const catalog = __TEST_CATALOG__;
const themes = new DataTransfer();
themes.items.add(new File([JSON.stringify(catalog)], 'themes.json', {type:'application/json'}));
get('#theme-files').files = themes.files;
get('#theme-files').dispatchEvent(new Event('change', {bubbles:true}));
await wait(() => cards().length === initialCards + catalog.themes.length - 1,
           'theme import');
async function exportThemes(selector, expected = 'Export requested') {
  get('#manager-status').textContent = '';
  click(selector);
  await wait(() => !get('#close-theme-manager').disabled &&
             get('#manager-status').textContent.includes(expected), selector + ' ' + expected);
}
click('#installed-themes input[value="' + defaults[0] + '"]');
await exportThemes('#export-themes');
await exportThemes('#export-separate-themes');
await exportThemes('#export-separate-themes', 'Could not export');
await exportThemes('#export-separate-themes', 'Export canceled');
click('#installed-themes input[value="test-blue"]');
await exportThemes('#export-themes');
click('#installed-themes input[value="' + defaults[0] + '"]');
await exportThemes('#export-themes');
await exportThemes('#export-all-themes');
click('#close-theme-manager');
const crossIds = [defaults[0], catalog.themes.at(-1).id];
const strawberry = cards().find(card => crossIds.includes(card.value));
const before = strawberry.value;
strawberry.closest('.theme-card').querySelector('.theme-variant').click();
if (strawberry.value === before || !crossIds.includes(strawberry.value) || document.documentElement.dataset.customTheme)
  throw Error('cross-source preview');
strawberry.click();
click('#close-themes');
click('#theme-toggle');
if (document.documentElement.dataset.customTheme !== before) throw Error('cross-source mode switch');
click('#themes-button');
await wait(() => get('#themes-dialog').open, 'open refreshed picker');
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
if (!libraryOpen) throw Error("Library did not reopen");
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
click('#library-toggle');
return 'ok';
"""
REOPEN = """
if (libraryOpen) throw Error("Library did not stay closed");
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
await wait(() => get('#themes-dialog').open, 'open refreshed picker');
if (get('#theme-grid input:checked')?.value !== 'test-gold' || get('#theme-grid .theme-variant:not([hidden])'))
  throw Error('personal theme without JAM');
click('.system-card input');
click('#close-themes');
click('.prompt-card[data-id="research-brief"]');
return 'ok';
"""


def check_theme_files(folder):
    def unique(pairs):
        assert len(dict(pairs)) == len(pairs)
        return dict(pairs)

    def read(name):
        path = folder / name
        data = json.loads(path.read_text(), object_pairs_hook=unique)
        assert data['Source'] == 'https://github.com/JramJAM'
        assert path.stat().st_mode & 0o077 == 0
        return data['themes']

    pair = read('Strawberry.json')
    assert [t['appearance'] for t in pair] == ['light', 'dark']
    assert pair[0]['pairedThemeId'] == pair[1]['id']
    assert read('split/Strawberry Light.json') == [pair[0]]
    assert read('split/Strawberry Dark.json') == [pair[1]]
    assert [p.name for p in (folder / 'conflict').iterdir()] == ['Strawberry Dark.json']
    assert (folder / 'conflict/Strawberry Dark.json').read_text() == 'keep'
    single = read('Blue ink.json')
    assert [t['id'] for t in single] == ['test-blue']
    assert single[0]['metadata']['Source'] == 'Synthetic sample'
    assert read('multiple/Strawberry.json') == pair
    assert read('multiple/Blue ink.json') == single
    collection = read('JAM Themes.json')
    personal = read('User Themes.json')
    assert pair == [DEFAULTS[0], PERSONAL_DARK]
    assert personal[0] == single[0] and personal[-1] == PERSONAL_DARK
    assert collection == DEFAULTS + personal


def exercise(phase):
    sys.path.insert(0, str(APP / 'linux'))
    from desktop import Library, GLib, Gio, Gtk, read_bounds
    folder = Path(os.environ['PROMPT_LIBRARY_DATA'])
    backup = folder / 'export.json'
    destinations = ['split', 'conflict', None, 'multiple'] if phase == 'edit' else []
    # Simulate only file selection. The WebKit message, save and reply are real.
    class Picker:
        def __init__(self, **kwargs):
            self.name = kwargs.get('initial_name')

        def save(self, window, cancel, callback):
            assert self.name
            GLib.idle_add(callback, self, None)

        def select_folder(self, window, cancel, callback):
            assert not self.name
            GLib.idle_add(callback, self, None)

        def save_finish(self, task):
            assert (self.name in ('Strawberry.json', 'Blue ink.json', 'JAM Themes.json')
                    or self.name.startswith('JAM Prompt Library '))
            path = backup if self.name.startswith('JAM Prompt Library ') else folder / self.name
            return Gio.File.new_for_path(str(path))

        def select_folder_finish(self, task):
            destination = destinations.pop(0)
            if destination is None:
                raise GLib.Error.new_literal(Gtk.DialogError.quark(), 'Dismissed', Gtk.DialogError.DISMISSED)
            path = folder / destination
            path.mkdir()
            if path.name == 'conflict':
                (path / 'Strawberry Dark.json').write_text('keep')
            return Gio.File.new_for_path(str(path))

    Gtk.FileDialog = Picker
    app = Library(shutil.which('node'))
    passed = False
    script = PHASES[phase]
    if phase == 'edit':
        catalog = subprocess.check_output([
            'node', '--input-type=module', '-e',
            "import { catalog } from './tests/themes.mjs'; console.log(JSON.stringify(catalog))"
        ], cwd=ROOT, text=True)
        incoming = json.loads(catalog)
        incoming['themes'].append(PERSONAL_DARK)
        script = script.replace('__DEFAULTS__', json.dumps([t['id'] for t in DEFAULTS]))
        script = script.replace('__TEST_CATALOG__', json.dumps(incoming))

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
                !root.dataset.customTheme && !root.classList.contains('appearance-transition') &&
                !get('#theme-toggle').disabled &&
                get('#theme-toggle').title === 'Use system default', 'high contrast');
              return 'ok';
            """, -1, None, None, None, None, check_appearance)
        else:
            passed = True
            app.window.close()

    def start():
        if not getattr(app, 'view', None) or app.view.is_loading():
            return True
        # GTK overrides apply only to this test process.
        app.settings.props.gtk_enable_animations = True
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
    assert not destinations
    check_theme_files(folder)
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
            subprocess.run([
                'node', '--input-type=module', '-e',
                "import { copyApp } from './tests/backend-fixture.mjs'; "
                "await copyApp(process.argv[1], process.argv[2], 'linux')", tmp, str(APP)
            ], cwd=ROOT, check=True)
            app = Path(tmp) / 'app'
            jam = app / 'assets' / 'JAM Themes.json'
            original = json.dumps({**BUNDLED, 'themes': DEFAULTS}).encode()
            jam.write_bytes(original)
            env = dict(os.environ, HOME=tmp, MESA_SHADER_CACHE_DISABLE='true',
                       XDG_DATA_HOME=tmp + '/share', XDG_CONFIG_HOME=tmp + '/config',
                       XDG_CACHE_HOME=tmp + '/cache', XDG_STATE_HOME=tmp + '/state', GSETTINGS_BACKEND='memory',
                       PROMPT_LIBRARY_PORT=str(port), PROMPT_LIBRARY_DATA=tmp + '/data',
                       JAM_TEST_APP=str(app))
            env.pop('PROMPT_LIBRARY_DEV_SOURCE', None)
            instance = hashlib.sha256(f"{app}\n{tmp}/data".encode()).hexdigest()
            try:
                for phase in PHASES:
                    if phase == 'reopen':
                        jam.unlink()
                    subprocess.run([sys.executable, '-IB', __file__, phase], env=env, check=True, timeout=40)
                    if phase != 'reopen':
                        assert jam.read_bytes() == original
                        check_server(port, instance)
                    else:
                        assert not jam.exists()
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
