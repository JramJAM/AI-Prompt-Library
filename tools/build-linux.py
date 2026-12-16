"""Pack the native Linux launcher and shared source. No bundled runtimes."""
import argparse
import gzip
import hashlib
import io
import os
from pathlib import Path
import re
import subprocess
import tarfile
import tempfile


ROOT = Path(__file__).resolve().parents[1]
TITLE = 'JAM AI Prompt Library'
LAUNCHER = 'jam-ai-prompt-library'
FILES = [
    LAUNCHER, 'README.md', 'App/linux/desktop.py', 'App/linux/bridge.mjs',
    'App/linux/io.github.JramJAM.PromptLibrary.svg',
    'App/server.mjs', 'App/assets.mjs', 'App/library.mjs', 'App/store.mjs', 'App/storage-worker.mjs',
    'App/public/index.html', 'App/public/style.css', 'App/public/icon.svg', 'App/public/app.js',
    'App/public/appearance.js', 'App/public/context-menu.js', 'App/public/drafts.js',
    'App/public/icons.js', 'App/public/requests.js', 'App/public/text.js',
    'App/public/modern-color-schemes.json',
]


def git(*args):
    return subprocess.check_output(['git', '--no-replace-objects', *args], cwd=ROOT, timeout=30)


def sources(head):
    if head:
        if head != git('rev-parse', 'HEAD').decode().strip() or git('diff', head, '--', 'tools/build-linux.py'):
            raise SystemExit('Use the builder and full commit ID from the checked out, reviewed revision.')

    def read(name):
        if name.startswith('App/') and name != 'App/public/modern-color-schemes.json':
            name = 'src/' + name[4:]
        if head:
            return git('cat-file', 'blob', f'{head}:{name}')
        path = ROOT / name
        if not path.is_file() or path.resolve() != path:
            raise SystemExit(f'Missing or linked file: {name}')
        return path.read_bytes()

    files = {name: read(name) for name in FILES}
    images = re.findall(r'!\[[^\]]*\]\(([^)]+)\)', files['README.md'].decode('utf-8'))
    if not images or not all(re.fullmatch(r'docs/screenshots/[\w-]+\.png', name) for name in images):
        raise SystemExit('Expected reviewed screenshots under docs/screenshots.')
    for name in images:
        files[name] = read(name)
    return {f'{TITLE}/{name}': data for name, data in files.items()}


def package(output, files):
    target = output / (TITLE + '-Linux.tar.gz')
    with tempfile.TemporaryDirectory(dir=output) as folder:
        preview = Path(folder) / target.name
        # Fixed archive metadata keeps private workstation details out of the package.
        with gzip.GzipFile(preview, 'wb', mtime=0) as compressed:
            with tarfile.open(fileobj=compressed, mode='w') as archive:
                for name, data in files.items():
                    member = tarfile.TarInfo(name)
                    member.mode = 0o755 if name == f'{TITLE}/{LAUNCHER}' else 0o644
                    member.size = len(data)
                    archive.addfile(member, io.BytesIO(data))
        with tarfile.open(preview, 'r:gz') as archive:
            if archive.getnames() != list(files) or any(
                    not item.isfile() or archive.extractfile(item).read() != files[item.name]
                    for item in archive):
                raise SystemExit('The built package does not match the selected files.')
        digest = hashlib.sha256(preview.read_bytes()).hexdigest()
        os.link(preview, target)  # Publish atomically without replacing an existing file.
    print(digest, target.name)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path, help='existing directory outside the checkout')
    parser.add_argument('--stage', action='store_true', help='Write a runnable directory instead of a tarball')
    parser.add_argument('--reviewed-head', help='package this exact HEAD instead of a working-tree preview')
    args = parser.parse_args()
    output = args.output.resolve()
    if not output.is_dir() or (not args.stage and (output == ROOT or ROOT in output.parents)):
        parser.error('Choose an existing output directory outside this checkout.')
    if not args.reviewed_head:
        print('Working-tree preview for local testing only.')
    try:
        files = sources(args.reviewed_head)
        if args.stage:
            (output / TITLE).mkdir()
            for name, data in files.items():
                path = output / name
                path.parent.mkdir(parents=True, exist_ok=True)
                with path.open('xb') as stream:
                    stream.write(data)
                if path.name == LAUNCHER:
                    path.chmod(0o755)
            print(output / TITLE)
        else:
            package(output, files)
    except FileExistsError:
        parser.error('Package already exists. Choose an empty output directory.')
    except (OSError, subprocess.SubprocessError):
        parser.error('Check your source files, revision, disk space and output folder permissions.')
