# SPDX-FileCopyrightText: 2026 JramJAM
# SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
"""Report upstream changes without editing runtime pins or issuing credentials."""
import json
import os
from pathlib import Path
import re
import subprocess
import sys
from urllib.request import urlopen


def github(path):
    return json.loads(subprocess.check_output(['gh', 'api', path]))


workflow = Path('.github/workflows/checks.yml').read_text()
restore = Path('tools/Restore-Desktop.ps1').read_text()
versions = {
    'electron/electron': 'v' + re.search(r"version = '([\d.]+)'", restore)[1],
    'rhysd/actionlint': re.search(r'actionlint/releases/download/([^/]+)', workflow)[1],
}
for repo, version in re.findall(r'uses: ([\w/-]+)(?:/init|/analyze)?@[a-f0-9]{40} # (v[\d.]+)', workflow):
    versions['/'.join(repo.split('/')[:2])] = version

pending = []
for repo, current in versions.items():
    releases = github('repos/' + repo + '/releases?per_page=50')
    latest = next(r['tag_name'] for r in releases if not r['prerelease'] and not r['draft']
                  and re.fullmatch(r'v\d+\.\d+\.\d+', r['tag_name']))
    if latest != current:
        pending.append(f'{repo}: {current} -> {latest}')

with urlopen('https://registry.npmjs.org/playwright/latest', timeout=30) as response:
    latest = json.load(response)['version']
playwright, = set(re.findall(r'playwright@([\d.]+)', workflow))
if playwright != latest:
    pending.append(f'Playwright: {playwright} -> {latest}')

report = '\n'.join('- ' + item for item in sorted(pending)) or 'No upstream changes found.'
print(report)
if 'GITHUB_STEP_SUMMARY' in os.environ:
    with open(os.environ['GITHUB_STEP_SUMMARY'], 'a', encoding='utf-8') as summary:
        print('### Dependency review', report, sep='\n', file=summary)

affected = []
for name, version in [('electron', versions['electron/electron'][1:]),
                      ('playwright', playwright), ('playwright-core', playwright)]:
    for advisory in github(f'advisories?ecosystem=npm&affects={name}%40{version}'):
        if not advisory['withdrawn_at']:
            affected.append(f"{name} {version}: {advisory['html_url']}")
if affected:
    sys.exit('\n'.join(affected))
