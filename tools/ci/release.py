# SPDX-FileCopyrightText: 2026 JramJAM
# SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
"""Build from the tagged revision. Only --publish makes GitHub changes."""
from datetime import datetime
import gzip
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tarfile
from urllib.parse import urlencode
from urllib.request import urlopen
from zipfile import ZipFile

REPO = 'JramJAM/Prompt-Library'
API = f'repos/{REPO}'
TEMP = Path(os.environ['RUNNER_TEMP'])
SHA = os.environ['GITHUB_SHA']
TAG = os.environ['GITHUB_REF_NAME']
SOURCE = f'https://github.com/{REPO}/archive/{SHA}.zip'
OUT = TEMP / 'distribution'
FILES = [f'JAM Prompt Library-{platform}-{TAG}{suffix}' for platform, suffix in (
    ('Windows', '.zip'), ('Linux', '.tar.gz'), ('Windows', '-FFmpeg-source.zip'))]


def require(ok, message):
    if not ok:
        raise SystemExit(message)


def run(*args, **kw):
    subprocess.run(args, check=True, **kw)


def digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def check_source():
    # Compare every path and byte with the local Git export, including CRLF rules.
    local = TEMP / 'local.zip'
    remote = TEMP / 'download.zip'
    run('git', 'archive', '--format=zip', '-o', local, SHA)
    with urlopen(SOURCE, timeout=90) as response:
        remote.write_bytes(response.read())
    with ZipFile(local) as expected, ZipFile(remote) as actual:
        prefix = f'Prompt-Library-{SHA}/'
        paths = [name for name in expected.namelist() if not name.endswith('/')]
        require(sorted(prefix + p for p in paths) ==
                sorted(n for n in actual.namelist() if not n.endswith('/')), 'Incomplete source')
        for name in paths:
            require(expected.read(name) == actual.read(prefix + name), 'Source differs: ' + name)

    folder = TEMP / 'companion'
    folder.mkdir()
    run('powershell.exe', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File',
        'tools/Prepare-RuntimeSource.ps1', '-OutputDirectory', folder)
    archive, = folder.glob('*.zip')
    with ZipFile(archive) as package:
        for name in ('ffmpeg', 'electron'):
            path = package.extract(name + '.tar', folder)
            with tarfile.open(path) as source:
                source.extractall(folder / name, filter='data')
    patches = folder / 'electron/patches/ffmpeg'
    series = (patches / '.patches').read_text().splitlines()
    require(len(series) == 5, 'Unexpected FFmpeg patch set')
    for patch in series:
        run('git', 'apply', patches / patch, cwd=folder / 'ffmpeg')
    return archive


def prepare():
    companion = check_source()
    OUT.mkdir()
    run('node', 'tests/portable.mjs', os.environ['BASELINE'], SHA, OUT)
    windows, = OUT.glob('*.zip')
    windows.rename(OUT / FILES[0])
    companion.rename(OUT / FILES[2])
    # Gzip implementations can differ. Require the exact tested tar, including modes.
    run(sys.executable, '-IB', 'tools/build-linux.py', OUT, '--reviewed-head', SHA)
    linux, = OUT.glob('*.tar.gz')
    with gzip.open(linux) as stream:
        require(hashlib.sha256(stream.read()).hexdigest() == os.environ['LINUX_PAYLOAD'],
                'Linux payload differs from the native test')
    linux.rename(OUT / FILES[1])
    (OUT / 'SHA256SUMS').write_text(''.join(f"{digest(OUT / n)}  {n.replace(' ', '.')}\n" for n in FILES),
                                    encoding='utf-8', newline='\n')


def api(path, *args):
    return json.loads(subprocess.check_output(['gh', 'api', f'{API}/{path}', *args]))


def verify_refs():
    repo = json.loads(subprocess.check_output(['gh', 'api', API]))
    require(repo['id'] == 1492994681 and repo['visibility'] == 'public' and repo['private'] is False
            and repo['default_branch'] == 'main', 'Unexpected repository')
    for ref in ('heads/main', 'tags/' + TAG):
        obj = api('git/ref/' + ref)['object']
        if obj['type'] == 'tag':
            obj = api('git/tags/' + obj['sha'])['object']
        require(obj['type'] == 'commit' and obj['sha'] == SHA, 'Release reference changed')


def verify_assets(release, hashes):
    require(release['tag_name'] == release['name'] == TAG, 'Wrong release')
    assets = release['assets']
    require(len(assets) == len(hashes), 'Unexpected asset count')
    for asset in assets:
        name = asset['name']
        require(name in hashes and asset['state'] == 'uploaded', 'Unexpected asset')
        with (TEMP / 'verify.bin').open('wb') as stream:
            run('gh', 'api', f"{API}/releases/assets/{asset['id']}",
                '-H', 'Accept: application/octet-stream', stdout=stream)
        require(digest(TEMP / 'verify.bin') == hashes[name], 'Download differs: ' + name)


def publish():
    verify_refs()
    releases = subprocess.check_output(['gh', 'api', '--paginate', API + '/releases',
                                        '--jq', '.[].tag_name']).decode().splitlines()
    require(TAG not in releases, 'Existing release or draft requires manual recovery')
    names = FILES + ['SHA256SUMS']
    hashes = {n: digest(OUT / n) for n in names}
    changes = api('releases/generate-notes', '-f', 'tag_name=' + TAG)['body']
    notes = f"""Download {FILES[0]} for Windows x64 or {FILES[1]} for Linux.
Extract into a fresh folder. Back up your library before upgrading.
On Windows, close the old app and server and copy the old app/data to the unused new app/data.
Linux uses your existing profile and requires Node 22+, Python 3, GTK 4.10+ and WebKitGTK 6.
See the included manual for setup. Verify downloads with SHA256SUMS.

[Corresponding application source]({SOURCE})
Electron includes FFmpeg. See {FILES[2]} for its source, patches and build references.

{changes}"""
    draft = api('releases', '-f', 'tag_name=' + TAG, '-f', 'name=' + TAG,
                '-f', 'target_commitish=' + SHA, '-f', 'body=' + notes, '-F', 'draft=true')
    endpoint = f"releases/{draft['id']}"
    for name in names:
        query = urlencode({'name': name.replace(' ', '.'), 'label': name})
        run('gh', 'api', '-X', 'POST', f'https://uploads.github.com/{API}/{endpoint}/assets?{query}',
            '--input', OUT / name, '-H', 'Content-Type: application/octet-stream', '--silent')
    expected = {name.replace(' ', '.'): value for name, value in hashes.items()}
    verify_assets(api(endpoint), expected)
    verify_refs()
    api(endpoint, '-X', 'PATCH', '-F', 'draft=false')
    public = api('releases/tags/' + TAG)
    require(public['id'] == draft['id'] and not public['draft'] and SOURCE in public['body'],
            'Publication mismatch')
    verify_refs()
    verify_assets(public, expected)


if __name__ == '__main__':
    if sys.argv[1:] == ['--check-source']:
        check_source()
    else:
        require(os.environ['GITHUB_EVENT_NAME'] == 'push' and os.environ['GITHUB_REF_TYPE'] == 'tag'
                and len(TAG) == 8 and datetime.strptime(TAG, '%Y%m%d').strftime('%Y%m%d') == TAG,
                'Expected a date tag push')
        {'--prepare': prepare, '--publish': publish}[sys.argv[1]]()
