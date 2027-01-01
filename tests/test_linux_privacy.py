# SPDX-FileCopyrightText: 2026 JramJAM
# SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
"""Exercise the guard using disposable Git objects and synthetic library data."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
SCANNER = ROOT / "tools" / "linux_privacy.py"
SEED = "0b312e965ead1fd54669d1ca18ef1d4a9a2e334d"
MARKER = "Synthetic unpublished text for fixture testing"


class PrivacyTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory(prefix="prompt privacy ")
        self.addCleanup(folder.cleanup)
        self.repo = Path(folder.name)
        self.data = self.repo / "synthetic"
        self.data.mkdir()
        self.env = {k: v for k, v in os.environ.items() if not k.upper().startswith("GIT_")}
        self.env.update(HOME=str(self.repo), XDG_DATA_HOME=str(self.repo / "xdg"),
                        LOCALAPPDATA=str(self.repo / "local"), PROMPT_LIBRARY_DATA=str(self.data), GIT_CONFIG_NOSYSTEM="1",
                        GIT_CONFIG_GLOBAL=os.devnull)
        self.git("init", "--quiet")
        self.git("config", "user.name", "Fixture")
        self.git("config", "user.email", "fixture@users.noreply.github.com")
        seed = self.git("cat-file", "blob", SEED, cwd=ROOT)
        self.assertEqual(self.git("hash-object", "-w", "--stdin", data=seed).strip().decode(), SEED)
        self.sample = dict(format="ai-prompt-library", schemaVersion=1, prompts=[
            dict(prompt=[dict(text=MARKER), dict(text="")], template=[dict(text="Tiny")], trashedAt="fixture")
        ], stories=[dict(steps=[dict(text="Fixture with café\nand more words")])])
        (self.data / "library.json").write_text(json.dumps(self.sample), encoding="utf-8")

    def git(self, *args, data=None, cwd=None):
        return subprocess.run(["git", *args], cwd=cwd or self.repo, env=self.env, input=data,
                              capture_output=True, check=True, timeout=20).stdout

    def stage(self, text, filename="example.txt"):
        path = self.repo / filename
        path.parent.mkdir(exist_ok=True, parents=True)
        path.write_bytes(text.encode() if isinstance(text, str) else text)
        self.git("add", "--force", "--", filename)

    def check(self, allowed, span=None):
        args = ["--range", span] if span else ["--staged"]
        result = subprocess.run([sys.executable, "-I", "-B", str(SCANNER), *args], cwd=self.repo,
                                env=self.env, capture_output=True, timeout=30)
        self.assertNotIn(MARKER.encode(), result.stdout + result.stderr)
        self.assertNotIn(str(self.repo).encode(), result.stdout + result.stderr)
        self.assertEqual(result.returncode, 0 if allowed else 1, result.stderr)
        if not allowed:
            self.assertIn(b"Privacy check stopped", result.stderr)

    @unittest.skipUnless(sys.platform == "linux", "Linux data directories")
    def test_default_and_override_are_both_checked(self):
        default = self.repo / "xdg/jam-ai-prompt-library"
        default.mkdir(parents=True)
        other = "Separate synthetic default library entry"
        (default / "library.json").write_text(json.dumps(self.sample).replace(MARKER, other))
        self.stage("Safe")
        self.check(True)
        for text in (other, MARKER):
            self.stage(text)
            self.check(False)

    @unittest.skipUnless(sys.platform == "linux", "Linux data directories")
    def test_fallback_without_override(self):
        self.env.pop("PROMPT_LIBRARY_DATA")
        default = self.repo / ".local/share/jam-ai-prompt-library"
        default.parent.mkdir(parents=True)
        self.data.rename(default)
        self.stage(MARKER)
        for value in ("relative", "", None):
            with self.subTest(xdg=value):
                if value is None:
                    self.env.pop("XDG_DATA_HOME")
                else:
                    self.env["XDG_DATA_HOME"] = value
                self.check(False)

    def test_safe_then_staged_only(self):
        self.stage("Tiny detail \ufdef\U0010ffff")
        self.check(True)
        self.stage("\uffff" + MARKER.upper() + "\U0001fffe")
        (self.repo / "example.txt").write_text("Safe working copy", encoding="utf-8")
        self.check(False)

    def test_quoted_template_and_decomposed_story(self):
        self.stage('value = "tiny"')
        self.check(False)
        self.stage("Fixture with cafe\u0301\\nand more words")
        self.check(False)

    def test_renamed_exports_and_damaged_library(self):
        self.stage(json.dumps(self.sample))
        self.check(False)
        self.stage(json.dumps(self.sample).encode("utf-16"))
        self.check(False)
        self.stage("Safe")
        (self.data / "library.json").write_text("Invalid " + MARKER)
        self.check(False)

    def test_export_without_local_library_and_secret(self):
        (self.data / "library.json").unlink()
        self.stage(json.dumps(self.sample))
        self.check(False)
        self.stage("ghp_" + "x" * 24)
        self.check(False)
        self.stage("Safe")
        self.check(True)

    def test_previous_commit_with_deleted_private_value(self):
        for text in ("First", MARKER, "Fixed"):
            self.stage(text)
            self.git("commit", "-qm", "Fixture")
        start = self.git("rev-parse", "HEAD~2").decode().strip()
        self.check(True)
        self.check(False, start + "..HEAD")
        self.check(False, "HEAD")

    def test_commit_message(self):
        self.stage("Release note")
        self.git("commit", "-qm", MARKER)
        self.check(False, "HEAD")

    def test_reused_blob_with_ignored_path(self):
        self.stage("safe")
        self.stage("ignored/\n", ".gitignore")
        self.git("commit", "-qm", "Safe")
        base = self.git("rev-parse", "HEAD").decode().strip()
        self.check(True, "HEAD")
        self.stage("safe", "ignored/file")
        self.git("commit", "-qm", "Reused blob")
        self.check(False, base + "..HEAD")

    def test_reviewed_screenshot(self):
        filename = "docs/screenshots/library.png"
        image = (ROOT / filename).read_bytes()
        self.stage(image, filename)
        self.check(True)
        self.stage(image + b"changed", filename)
        self.check(False)

    def test_development_profile(self):
        self.env["LOCALAPPDATA"] = str(self.data)
        data = self.data / "JAM AI Prompt Library" / "Development"
        data.mkdir(parents=True)
        (self.data / "library.json").rename(data / "library.json")
        self.stage(MARKER)
        self.check(False)

    def test_standard_data_path_and_immutable_examples(self):
        data = self.repo / "App" / "data"
        data.mkdir(parents=True)
        seed = self.git("cat-file", "blob", SEED).decode()
        example = next(line for line in seed.splitlines() if "['code-review'," in line).split("'")[9]
        self.sample["prompts"][0]["prompt"].append(dict(text=example))
        (data / "library.json").write_text(json.dumps(self.sample), encoding="utf-8")
        (self.data / "library.json").unlink()
        self.stage(example)
        self.check(True)
        self.stage(MARKER)
        self.check(False)


if __name__ == "__main__":
    unittest.main()
