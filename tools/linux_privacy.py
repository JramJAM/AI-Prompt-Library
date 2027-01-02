"""Local Git privacy checks for JAM AI Prompt Library. Run at the checkout root."""
import argparse
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import unicodedata


SEED = "0b312e965ead1fd54669d1ca18ef1d4a9a2e334d"
# A binary file cannot be cleared on the strength of a text scan alone.
IMAGES = {
    "docs/screenshots/conflict.png": {
        "906436e3e382c92543c592d35d0f417690cc2d7d",
    },
    "docs/screenshots/sharing.png": {
        "23188ef58e2bf360789355488d77a2000cc5fac6",
    },
    "docs/screenshots/fill.png": {
        "0b643aec35583caac1eae34d22e10f6449ac1ffe",
        "dc3ce966abdcbe94f5c552f8acaab2265e7d9e38",
        "ff8982172f31b10f8ff478fa5d4cfc8b17b87abf",
        "540952cee0846e2bd1a3a223c4750251fad0e7ba",
        "b8fd90b2077028f3851b215928a1200326464bd6",
    },
    "docs/screenshots/history.png": {
        "2045a333222f01233ed0bc08f745888abbe63657",
        "463edd2ba828d43dcbd4e8f8d8796161e2eea84e",
        "cf2b78782ba90da120db3ef3e1f633e83e09a913",
        "1170a68b0341ba9a526cb6fa33ea6b83b16d21b8",
        "b3ff95a4014ee0f4f62f56a89b9450c3e0bf1910",
    },
    "docs/screenshots/library.png": {
        "339d48b5a00fb1b91a06b45a7bbc590ef702a3c2",
        "26c85e39dcecb05ac64dbd84d041f069d2f5bf7e",
        "fec08a66d16a916134e2c02ba53d173f427a2fca",
        "5a0ab82dfa346cb11f353a1476cf0f9fa7a2de16",
        "78820f8e1b1a539e60bfd526bdfbddd8ca40147f",
    },
    "docs/screenshots/story.png": {
        "3ff89eaac4616498dc5acc8d009d8e9107ce9b09",
        "80af694a48adafc000ee99b408f892c0db352b30",
        "4f04bfe7c015131bbb0a4101617e35aebeca2e19",
        "c3b71982c6c845464df9de4d19e84fa77aae5d67",
        "b776c9d19d98d9d6128f9a148b7b001a15cb2eb7",
    },
    "docs/screenshots/theme-manager.png": {
        "2140e91729d8d045acae91cd07445dabbd7d5bd3",
        "3c3251ea9761879a260c2cb5771fe50c4e9197c5",
        "3d10fa0ea27a9b28625c1c85571ead5b72f67732",
        "bb2fc11627c51683cf7eae9afa69ccd0198584ec",
    },
    "docs/screenshots/themes.png": {
        "407810d6a6dd065f443ee4186f1c169867c6838a",
        "bd61ab4136d54401c9f442d70c28cf6bc85ad9ce",
        "35a36ecbae776817cf5de79a5909b3e1256173ad",
        "c1b2bc84575b7c77ddaec29c7d6726c6ea3f298b",
        "bb64f99533f1188bf9f772a3f5f75bbd5d855cf6",
        "628b09a8850e4dcb442600e2aee305d907967f83",
        "c64c72ceeba7147c14f33fa06157ff18e445fa52",
    },
}
CONFIGS = {"src/desktop/package.json", "src/public/modern-color-schemes.json",
           "App/desktop/package.json", "App/public/modern-color-schemes.json"}
PRIVATE_FILE = re.compile(
    r"(^|/)(data|backups|exports|desktop-profile|runtime|node_modules|secrets|\.ssh)(/|$)"
    r"|(^|/)(library\.json.*|\.env(?:\..*)?|id_rsa|id_ed25519)$"
    r"|\.(?:log|bak|db|sqlite3?|zip|tar|gz|7z|rar|exe|dll|pfx|pem|p12|key|kdbx|pyc)$", re.I)
EXPORT = re.compile(r'"format"\s*:\s*"ai-prompt-library"', re.I)
SECRET = re.compile(
    r"gh[pousr]_[a-z0-9]{20,}|github_pat_[a-z0-9_]{20,}|AKIA[A-Z0-9]{16}"
    r"|-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----|https?://[^\s/@]+@"
    r"|\b[A-Z]:[\\/]users[\\/]|/(?:home|Users)/[^/\s]+/"
    r"|\b(?:10\.\d+|172\.(?:1[6-9]|2\d|3[01])|192\.168|169\.254)\.\d+\.\d+\b", re.I)


class Blocked(Exception):
    """Use fixed messages only. Git and local file errors may contain private text."""


def git(*args, data=None, expected=(0,)):
    result = subprocess.run(["git", "--no-replace-objects", *args], input=data,
                            capture_output=True, timeout=60)
    if result.returncode not in expected:
        raise Blocked("Cannot verify Git objects, ignore rules or history.")
    return result.stdout


def comparable(text):
    return re.sub(r"(?:\\r\\n|\\[rnt]|\s)+", " ", unicodedata.normalize("NFC", text)).strip()


def private_text():
    # Never let a pending edit to the seed whitelist a private sample.
    original = git("cat-file", "blob", SEED).decode("utf-8")
    rows = re.findall(r"^\s*\['.*$", original, re.M)
    if len(rows) != 6:
        raise Blocked("Expected the original examples.")
    examples = set()
    for row in rows:
        columns = re.findall(r"'([^']*)'", row)
        examples.update(comparable(columns[i]) for i in (4, 5))

    saved = set()
    directories = {Path("App/data"), Path("dist/windows/JAM AI Prompt Library/App/data")}
    if os.environ.get("LOCALAPPDATA"):
        base = Path(os.environ["LOCALAPPDATA"]) / "JAM AI Prompt Library"
        directories.update((base / "Development", base / "Recovery-c794753/App/data"))
    # An override must never hide the normal Linux library from Git checks.
    if sys.platform == "linux":
        root = Path(os.environ.get("XDG_DATA_HOME", ""))
        if not root.is_absolute():
            root = Path.home() / ".local/share"
        directories.add(root / "jam-ai-prompt-library")
    if os.environ.get("PROMPT_LIBRARY_DATA"):
        directories.add(Path(os.environ["PROMPT_LIBRARY_DATA"]))
    for directory in directories:
        path = directory / "library.json"
        try:
            path.lstat()
        except FileNotFoundError:
            continue
        if not path.is_file():
            raise Blocked("Cannot read the local library.")
        library = json.loads(path.read_text(encoding="utf-8-sig"))
        if library["format"] != "ai-prompt-library" or library["schemaVersion"] != 1:
            raise Blocked("Unrecognized local library.")
        for collection, fields in (("prompts", ("prompt", "template")), ("stories", ("steps",))):
            items = library.get(collection, []) if collection == "stories" else library[collection]
            if not isinstance(items, list):
                raise Blocked("Invalid library collection.")
            for item in items:
                for field in fields:
                    if not isinstance(item[field], list):
                        raise Blocked("Invalid library history.")
                    for version in item[field]:
                        body = comparable(version["text"])
                        if body and body not in examples:
                            saved.add(body.casefold())
    return saved


def scan(text, saved):
    if EXPORT.search(text.replace("\0", "")):
        raise Blocked("A library or export was found.")
    if SECRET.search(text):
        raise Blocked("Potential credential, private network address or user path.")
    if not saved:
        return
    normalized = comparable(re.sub(r"""\\(["'])""", r"\1", text)).casefold()
    for body in saved:
        if body not in normalized:
            continue
        if (len(body.encode("utf-16-le")) >= 32
                or any(comparable(line).casefold() == body for line in text.splitlines())
                or re.search("""["']""" + re.escape(body) + """["']""", normalized)):
            raise Blocked("Content matches saved prompt, template or story text.")


def inspect_entries(entries, saved, seen):
    paths = []
    for row in entries.split(b"\0"):
        if not row:
            continue
        metadata, raw = row.split(b"\t", 1)
        mode, second, third = metadata.decode("ascii").split()
        if mode not in {"100644", "100755"} or (second != "blob" and third != "0"):
            raise Blocked("Unsupported or unresolved Git entry.")
        oid = third if second == "blob" else second
        path = raw.decode("utf-8")
        if (PRIVATE_FILE.search(path) or "\\" in path or not path.isprintable()
                or (path.lower().endswith(".json") and path not in CONFIGS)):
            raise Blocked("Private or unsupported path.")
        # Reusing a blob under a different path must never skip the path check.
        paths.append(raw)
        scan(path, saved)
        image = path.lower().endswith(".png")
        if image and oid not in IMAGES.get(path, ()):
            raise Blocked("Unreviewed screenshot. Verify image, metadata and Git blob.")
        if (oid, image) in seen:
            continue
        seen.add((oid, image))
        blob = git("cat-file", "blob", oid)
        if not image and b"\0" in blob:
            raise Blocked("Unreviewed binary file.")
        scan(blob.decode("utf-8", errors="replace" if image else "strict"), saved)
    if paths:
        git("check-ignore", "--no-index", "--stdin", "-z",
            data=b"\0".join(paths) + b"\0", expected=(1,))


def revision(value):
    if not re.fullmatch(r"(?:HEAD|[0-9a-f]{40}|origin/main|main)", value):
        raise Blocked("Use full commit IDs, HEAD, main or origin/main.")
    return git("rev-parse", "--verify", value + "^{commit}").decode("ascii").strip()


def inspect_history(span, saved):
    if git("rev-parse", "--is-shallow-repository").strip() != b"false":
        raise Blocked("A complete history is required.")
    endpoints = span.split("..")
    if len(endpoints) == 2:
        base, head = map(revision, endpoints)
        git("merge-base", "--is-ancestor", base, head)
        span = base + ".." + head
    else:
        span = revision(span)
    seen = set()
    for raw in git("rev-list", span, "--").splitlines():
        oid = raw.decode("ascii")
        commit = git("cat-file", "commit", oid).decode("utf-8")
        scan(commit, saved)
        headers = commit.split("\n\n", 1)[0]
        for role in ("author", "committer"):
            if not re.search(r"^" + role + r" [^<>\n]+ <[^@\s<>]+@users\.noreply\.github\.com> \d+ [+-]\d{4}$",
                             headers, re.M):
                raise Blocked("Use a GitHub noreply identity.")
        inspect_entries(git("ls-tree", "-rz", oid), saved, seen)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--staged", action="store_true")
    mode.add_argument("--range", metavar="BASE..HEAD")
    args = parser.parse_args()
    if git("rev-parse", "--show-prefix").strip():
        raise Blocked("Run from the project root.")
    saved = private_text()
    if args.staged:
        inspect_entries(git("ls-files", "--stage", "-z"), saved, set())
    else:
        inspect_history(args.range, saved)


if __name__ == "__main__":
    try:
        main()
    except Blocked as exc:
        sys.exit("Privacy check stopped. " + str(exc))
    except Exception:
        sys.exit("Privacy check stopped. Verify the local library and Git objects.")
