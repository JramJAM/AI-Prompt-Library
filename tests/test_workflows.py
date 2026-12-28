# SPDX-FileCopyrightText: 2026 JramJAM
# SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
"""Guard the hosted runner policy on every workflow, including new jobs."""
from pathlib import Path
import re
import unittest

import yaml

PUBLIC = ("github.repository_id == '1492994681' && github.event.repository.visibility == 'public'"
          " && toJSON(github.event.repository.private) == 'false'")


class WorkflowTests(unittest.TestCase):
    def test_jobs(self):
        paths = list(Path('.github/workflows').glob('*.y*ml'))
        self.assertTrue(paths)
        for path in paths:
            workflow = yaml.load(path.read_text(), Loader=yaml.BaseLoader)
            self.assertEqual(workflow['permissions'], {'contents': 'read'})
            for name, job in workflow['jobs'].items():
                with self.subTest(path=path, job=name):
                    condition = job['if']
                    self.assertTrue(condition == PUBLIC or condition.startswith(PUBLIC + ' && '))
                    self.assertNotIn('||', condition.replace(
                        "(github.event_name == 'schedule' || github.event_name == 'workflow_dispatch')", ''))
                    self.assertIn(job['runs-on'], ('ubuntu-24.04', 'windows-2025'))
                    if job.get('permissions', {}).get('contents') == 'write':
                        self.assertEqual(name, 'release')
                        self.assertIn("github.event_name == 'push' && github.ref_type == 'tag'", condition)
                        self.assertEqual(set(job['needs']), {'linux', 'windows', 'security'})
                    for step in job['steps']:
                        if 'uses' in step:
                            action, pin = step['uses'].split('@')
                            self.assertIn(action, ('actions/checkout', 'actions/setup-node',
                                                   'github/codeql-action/init', 'github/codeql-action/analyze'))
                            self.assertTrue(re.fullmatch('[0-9a-f]{40}', pin))
                            if action == 'actions/setup-node':
                                self.assertEqual(step['with']['package-manager-cache'], 'false')


if __name__ == '__main__':
    unittest.main()
