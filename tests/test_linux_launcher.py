# SPDX-FileCopyrightText: 2026 JramJAM
# SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
"""Exercise the Linux entry point without touching the user's menu or browser."""
import hashlib
import http.client
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import time
import unittest


ROOT = Path(__file__).resolve().parents[1]
NAME = 'jam-prompt-library'
APP_ID = 'io.github.JramJAM.PromptLibrary'
NODE = shutil.which('node')


@unittest.skipUnless(sys.platform == 'linux', 'Linux integration')
class Launcher(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory(prefix='JAM é ')
        self.addCleanup(folder.cleanup)
        self.home = Path(folder.name)
        self.data = self.home / 'Library'
        self.entry = self.home / 'share/applications' / (APP_ID + '.desktop')
        self.env = dict(os.environ, HOME=str(self.home),
                        XDG_DATA_HOME=str(self.home / 'share'),
                        XDG_CACHE_HOME=str(self.home / 'cache'),
                        XDG_CONFIG_HOME=str(self.home / 'config'),
                        XDG_STATE_HOME=str(self.home / 'state'),
                        PROMPT_LIBRARY_DATA=str(self.data), PROMPT_LIBRARY_PORT='0')
        self.assertTrue(NODE, 'Node.js is required')

    def command(self, *args, success=True, **env):
        result = subprocess.run(args, cwd=self.home, capture_output=True, timeout=30,
                                text=True, env={**self.env, **env})
        if success:
            self.assertEqual(result.returncode, 0, result.stderr)
        else:
            self.assertNotEqual(result.returncode, 0)
        return result

    def test_menu_escaping_launch_update_and_removal(self):
        # Use a probe in place of the UI to verify the real desktop file parser.
        root = self.home / 'Café "$x" 50% (試験)'
        desktop = root / 'app/linux'
        desktop.mkdir(parents=True)
        launcher = root / NAME
        shutil.copy2(ROOT / NAME, launcher)
        shutil.copy2(ROOT / 'src/linux' / (APP_ID + '.svg'), desktop)
        (desktop / 'bridge.mjs').touch()
        (desktop / 'desktop.py').write_text(
            'import sys, pathlib\n(pathlib.Path.home() / "called").write_text(sys.argv[1])')
        node = self.home / 'node version'
        node.symlink_to(NODE)
        self.command(launcher, '--install', '--node', node)
        self.assertIn('Name=JAM Prompt Library', self.entry.read_text().splitlines())
        self.assertIn('Terminal=false', self.entry.read_text())
        if shutil.which('desktop-file-validate'):
            self.command('desktop-file-validate', self.entry)
        self.command('gio', 'launch', self.entry)
        called = self.home / 'called'
        for _ in range(100):
            if called.exists() and called.stat().st_size:
                break
            time.sleep(.05)
        self.assertEqual(called.read_text(), str(node))
        moved = root.rename(self.home / 'New folder')
        self.command(moved / NAME, '--install')
        self.assertIn(str(moved), self.entry.read_text())
        self.data.mkdir()
        sentinel = self.data / 'keep'
        sentinel.write_text('saved')
        self.command(moved / NAME, '--uninstall')
        self.assertFalse(self.entry.exists())
        self.assertEqual(sentinel.read_text(), 'saved')
        self.entry.write_text('unrelated')
        for option in ['--uninstall', '--install']:
            self.command(moved / NAME, option, success=False)
            self.assertEqual(self.entry.read_text(), 'unrelated')

    def test_startup_errors(self):
        for node in [self.home / 'missing', '/usr/bin/false']:
            result = self.command(ROOT / NAME, '--node', node, success=False)
            self.assertIn('Node.js 22', result.stderr)
        result = self.command(ROOT / NAME, '--browser', PROMPT_LIBRARY_PORT='65536', success=False)
        self.assertIn('PROMPT_LIBRARY_PORT', result.stderr)
        self.assertFalse(self.data.exists())

    def build(self):
        result = self.command('/usr/bin/python3', '-IB', ROOT / 'tools/build-linux.py', self.home)
        path = self.home / 'JAM Prompt Library-Linux.tar.gz'
        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        self.assertIn(digest, result.stdout)
        self.command('/usr/bin/python3', '-IB', ROOT / 'tools/build-linux.py', self.home, success=False)
        self.assertEqual(hashlib.sha256(path.read_bytes()).hexdigest(), digest)
        assets = self.command(NODE, '--input-type=module', '--eval',
                              "import {assets} from " + json.dumps((ROOT / 'src/assets.mjs').as_uri()) + "; "
                              "console.log(JSON.stringify([...assets.values()].map(([x]) => x)))").stdout
        expected = {
            NAME, 'app/LICENSE', 'app/README.md', 'app/linux/desktop.py', 'app/linux/bridge.mjs',
            'app/linux/' + APP_ID + '.svg', 'app/server.mjs', 'app/http-server.mjs', 'app/server-control.mjs', 'app/assets.mjs',
            'app/library.mjs', 'app/store.mjs', 'app/storage-worker.mjs', 'app/assets/JAM Themes.json',
            *('app/public/' + x for x in json.loads(assets)),
            *('app/' + image for image in re.findall(r'!\[[^\]]*\]\(([^)]+)\)', (ROOT / 'README.md').read_text())),
        }
        with tarfile.open(path) as archive:
            self.assertCountEqual(archive.getnames(), ['JAM Prompt Library/' + x for x in expected])
            for member in archive:
                self.assertTrue(member.isfile())
                self.assertFalse(member.uname or member.gname)
                name = member.name.split('/', 1)[1]
                self.assertEqual(member.mode, 0o755 if name == NAME else 0o644)
                if name != 'app/README.md':
                    source = name[4:] if name == 'app/LICENSE' or name.startswith('app/docs/') else name.replace('app/', 'src/', 1)
                    if name == 'app/assets/JAM Themes.json':
                        source += '.in'
                    self.assertEqual(archive.extractfile(member).read(), (ROOT / source).read_bytes())
            archive.extractall(self.home, filter='data')
        package = self.home / 'JAM Prompt Library'
        self.assertEqual({item.name for item in package.iterdir()}, {NAME, 'app'})
        manual = package / 'app/README.md'
        guide = manual.read_text()
        self.assertIn('`app/README.md`', guide)
        images = re.findall(r'!\[[^\]]*\]\(([^)]+)\)', guide)
        self.assertTrue(images)
        for image in images:
            self.assertTrue((manual.parent / image).is_file())
        return package

    def test_browser_open_failure_stops_new_server(self):
        opener = self.home / 'gio'
        opener.write_text('#!/bin/sh\necho "$2" > "$HOME/url"\nexit 1\n')
        opener.chmod(0o700)
        failed = self.command(ROOT / NAME, '--browser', success=False,
                              PATH=f'{self.home}:{os.environ["PATH"]}')
        self.assertIn('Could not open your browser', failed.stderr)
        url = (self.home / 'url').read_text().strip()
        self.assertRegex(url, r'^http://127\.0\.0\.1:\d+/$')
        connection = http.client.HTTPConnection('127.0.0.1', int(url.split(':')[-1][:-1]), timeout=2)
        try:
            with self.assertRaises(ConnectionRefusedError):
                connection.connect()
        finally:
            connection.close()

    def test_archive_browser_launch_conflict_and_upgrade(self):
        package = self.build()
        # Intercept only browser dispatch. The packaged server and storage are real.
        opener = self.home / 'gio'
        opener.write_text('#!/bin/sh\ntest "$1" = open && echo "$2" > "$HOME/url"\n')
        opener.chmod(0o700)
        self.env['PATH'] = f'{self.home}:{os.environ["PATH"]}'
        # Seed the old default path, then reopen it using the isolated XDG defaults.
        self.env['PROMPT_LIBRARY_DATA'] = str(self.home / 'share/jam-ai-prompt-library')
        filename = 'app/assets/JAM Themes.json'
        bundled = (package / filename).read_bytes()
        personal = self.home / 'share/jam-ai-prompt-library/User Themes.json'
        for revision in [0, 1]:
            if revision == 1:
                del self.env['PROMPT_LIBRARY_DATA']
                (package / filename).unlink()
            launcher = package / NAME
            self.command(launcher, '--browser')
            url = (self.home / 'url').read_text().strip()
            self.assertRegex(url, r'^http://127\.0\.0\.1:\d+/$')
            port = url.split(':')[-1][:-1]

            def request(route, body=None, status=200):
                connection = http.client.HTTPConnection('127.0.0.1', int(port), timeout=5)
                try:
                    if body is None:
                        connection.request('GET', route)
                    else:
                        connection.request('POST', route, json.dumps(body),
                                           {'Content-Type': 'application/json', 'X-Prompt-Library': '1'})
                    response = connection.getresponse()
                    self.assertEqual(response.status, status)
                    return json.loads(response.read())
                finally:
                    connection.close()

            try:
                self.assertEqual(request('/api/library')['revision'], revision)
                request('/assets/JAM%20Themes.json', status=404)
                request('/assets/User%20Themes.json', status=404)
                themes = request('/api/themes')
                if revision == 0:
                    defaults = json.loads(bundled)
                    self.assertEqual(json.loads(themes['defaults']['text']), defaults)
                    self.assertIsNone(themes['personal']['text'])
                    self.assertFalse(personal.exists())
                    fixture = (ROOT / 'tests/themes.mjs').as_uri()
                    sample = json.loads(self.command(
                        NODE, '--input-type=module', '--eval',
                        "import {catalog} from " + json.dumps(fixture) + "; "
                        "console.log(JSON.stringify(catalog.themes[0]))").stdout)
                    saved = request('/api/themes', {
                        'action': 'add', 'text': json.dumps({'themes': [sample]}),
                        'revisions': {key: value['revision'] for key, value in themes.items()},
                    })
                    self.assertEqual((package / filename).read_bytes(), bundled)
                    document = json.loads(personal.read_bytes())
                    self.assertEqual([item['id'] for item in document['themes']], [sample['id']])
                    self.assertEqual(document['Source'], 'https://github.com/JramJAM')
                    self.assertEqual(json.loads(saved['personal']['text']), document)
                else:
                    self.assertIsNone(themes['defaults']['text'])
                    self.assertFalse((package / filename).exists())
                    self.assertEqual(json.loads(themes['personal']['text']), document)
                self.command(launcher, '--browser', PROMPT_LIBRARY_PORT=port)
                self.command(launcher, '--browser', PROMPT_LIBRARY_PORT=port,
                             PROMPT_LIBRARY_DATA=str(self.home / 'library'), success=False)
                if revision == 0:
                    request('/api/library', {'revision': 0, 'action': 'createStory',
                                             'values': {'title': 'Example'}})
            finally:
                self.assertTrue(request('/api/shutdown', {})['stopping'])
                for _ in range(50):
                    try:
                        request('/api/status')
                    except ConnectionRefusedError:
                        break
                    time.sleep(.05)
                else:
                    self.fail('The test server did not stop.')
            package = package.rename(self.home / f'Updated {revision}')


if __name__ == '__main__':
    unittest.main()
