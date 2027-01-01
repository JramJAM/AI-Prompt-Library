# JAM Prompt Library

Apply the owner's current global AGENTS.md. For inspection alone, use read-only commands and skip the development and synchronization steps below.

## Source and local runtime

Use `src/` for application code and the desktop manifest. The browser and Linux development launchers load source directly. Build the Windows desktop in `dist/windows/` with `tools/Build-Portable.ps1`. Keep `app/` inside portable outputs. Never delete older checkout data. See [Contributing](CONTRIBUTING.md).

## Project and privacy

- Use this development checkout only. The authorized destination is **JramJAM/Prompt-Library**, repository ID 1492994681, branch **main** tracking **origin/main**. Routine synchronization of reviewed work is authorized. Never import another project's files or history, change visibility or publish elsewhere.
- `JAM Prompt Library Server.cmd` starts or reuses the loopback Node server and opens the default browser unless given `-NoBrowser`. `JAM Prompt Library.exe` is built locally from `src/desktop/Launcher.cs` and opens Electron. Package it beside `JAM Prompt Library Server.bat`, which runs the loopback server using bundled Electron in Node mode. All modes share `src/public`, `src/assets.mjs` and the storage worker. Keep the browser and desktop asset list, portable builder and package tests in step.
- Preserve `%LOCALAPPDATA%\JAM AI Prompt Library\Development`, legacy `App/data` and portable profiles, including the live library, private recovery files and desktop profile. Keep prompts, stories, drafts, exports, backups, credentials, machine details, logs, generated launchers, runtime and dependencies out of Git. Never print private values. Test with synthetic data in an isolated `PROMPT_LIBRARY_DATA`, separate browser profile and unused `PROMPT_LIBRARY_PORT`. Clean up only your own files and processes in finally blocks and verify removal.

## Cross-platform development

- Maintain Windows x64 and Linux together on this branch. Share the UI, theme importer, asset list, JSON format, commands and worker. Keep Electron, PowerShell, C# and Windows storage in their existing paths. Windows staging uses `tools/Build-Portable.ps1` with Windows PowerShell 5.1 and .NET Framework 4.x. Build the portable ZIP with `tools/Build-Portable.ps1` per Development.md.
- Linux uses system Python 3, GTK 4.10+, WebKitGTK 6.0 and Node.js 22+. Run `./jam-prompt-library` or add `--browser`. Keep GTK and its private Node bridge in `src/linux`. Window placement belongs to the compositor. Preserve separate XDG data, cache and state, native contrast and live appearance. Never copy a Windows profile into Linux.
- Run `node --test tests/*.test.mjs` and `node tests/ui.mjs` with Playwright on each affected platform. On Linux also run `python3 -IB tests/test_linux_launcher.py` and `python3 -IB tests/linux_desktop.py`. Build a separate Linux archive with `python3 -IB tools/build-linux.py OUTPUT_DIRECTORY`. Follow Development.md for revision checks, display testing and Windows-only validation. Keep both manifests, tests, screenshots and the manual aligned. Report which platforms actually ran.

## Authorized development

1. From the repository root inspect status, staged and unstaged changes, untracked files, history, branch and upstream. On Windows run `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\tools\Sync-Project.ps1` before edits. On Linux use the shared sync helper. Re-read updated instructions. A clean HEAD is the baseline. Preserve unrelated edits and partial staging with separate local-only checkpoints per the global policy.
2. Follow [Development.md](docs/Development.md) for the Windows build, Node tests, UI checks and release packaging. Keep [README.md](README.md) as the single public manual. Refresh affected screenshots from the running app with synthetic examples and inspect the images. Use the global release and same-day recovery rules only on explicit request.
3. Keep Windows System Default on fresh profiles. Keep the standard Color themes picker and paired mode button. The sun means light and the moon means dark. The accessible name and tooltip describe the action. Switch directly from custom colors to the opposite standard mode, following the system when it matches and saving an app override otherwise. Use semantic tokens in `src/public/style.css`. Load user-imported schema-2 themes in file order through `appearance.js`. No duplicated palettes, derived custom shades, component-specific IDs or external theme dependency. Test live system updates, contrast priority, reduced transparency, persistence and fallback in both modes. Check every theme for token or catalog changes.
4. Verify the Git identity. In a fresh owner clone use repository-local `JramJAM` and `49222146+JramJAM@users.noreply.github.com`. Review candidate files, stage explicit paths, inspect the full staged diff, run `git diff --cached --check` and `git ls-files -ci --exclude-standard`. Commit only validated task work.

## Portable privacy checks

On Linux, the scanner automatically checks the default library under `$XDG_DATA_HOME/jam-ai-prompt-library` (falling back to `~/.local/share/jam-ai-prompt-library` for unset or relative XDG paths) and any separate `PROMPT_LIBRARY_DATA` directory in one pass. Keep existing overrides intact for Git and privacy checks. Use isolated synthetic profiles for tests. The Linux policy below pins the reviewed scanner. Keep unapproved screenshots in `docs/screenshots/review/` until image and scanner updates are authorized together.

Run `python3 -I -B tools/linux_privacy.py --staged` from the checkout root before committing on Linux. Before displaying outgoing patches, run `python3 -I -B tools/linux_privacy.py --range origin/main..HEAD`. Stop if a check fails. Review all outgoing commits, paths, author details, messages and binary files. Publish only the reviewed revision with the shared sync helper. Follow [the privacy checks](docs/Development.md#portable-privacy-checks) for test instructions. Never copy a private library to another computer to run a scan.

## Reviewed sync on Windows

For previously pending work and after each task, validate all outgoing commits. Before displaying outgoing patches run the following from PowerShell and stop on any failure.

```powershell
$reviewed = git rev-parse HEAD
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\tools\Check-LibraryPrivacy.ps1 -Head $reviewed -Base (git rev-parse origin/main)
```

Inspect `git log --format=fuller --stat -p origin/main..main`, including intermediate changes, author details, messages and each binary file. Recheck HEAD and both destination URLs. Only for the same reviewed revision run the following.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\tools\Sync-Project.ps1 -ReviewedHead $reviewed
git status --short --branch
git rev-list --left-right --count main...origin/main
```

For changes to the Windows sync helper, run `powershell.exe -NoProfile -ExecutionPolicy Bypass -File tests/sync.ps1` to test public and private repository checks offline.

Some checkouts also use an independent copy of the privacy checker in the local pre-push hook. When maintaining that checker, run the privacy regression tests and compare the installed copy to the previous reviewed script. Preserve custom hooks. Never disable a hook or skip a file to make a push pass.

The helper verifies GitHub identity, visibility and default branch, fetches main, allows only safe fast-forwards, repeats privacy checks, pushes the reviewed main alone and compares GitHub and local tips. Accept public or private visibility only when GitHub's private flag agrees. Apply the same privacy checks in both cases. Expect two zeros. Revalidate any fast-forward. On rejection fetch and inspect both sides. Stop for divergence, overlapping changes, an uncertain destination or privacy risk. Keep commits local during outages, report pending sync and retry when authorized. Never bypass checks, force a push, stash automatically, rewrite history or move tags during routine sync.

## Shared Linux workflow

For the owner's linked Linux checkout, run these steps automatically on authorized development and synchronization tasks. Skip them for read-only requests. Use the existing Windows procedure on Windows.

Linux privacy policy (one JSON line for the owner helper)

```json
{"repository":"Prompt-Library","id":1492994681,"branch":"main","scanner":"tools/linux_privacy.py","sha256":"3b175ad730f7f661a95d2c47a004824366762700f8a4a05504218641edb293b4","mode":"range"}
```

Set `helper="${CODEX_HOME:-$HOME/.codex}/shared/project_sync.py"`. Before first use or a policy change, independently verify the destination, scanner, mode and SHA-256 against reviewed history. During migration compare with the previous trusted pin. After review run `python3 -I -B "$helper" --approve-policy DIGEST` with the SHA-256 of the exact JSON line without its newline. Never approve based solely on checkout contents. Keep approvals outside this repository on each computer. Changes to this scanner require an updated policy here and a fresh local review. Preserve existing hooks throughout migration.

1. From the project root, check status, current branch, upstream and origin URLs. Run `python3 -I -B "$helper"` before editing. It verifies the repository, fetches, fast-forwards when safe and installs or verifies the reviewed local hooks. Preserve custom hooks. Stop on conflicts or an unrecognized scanner.
2. Review staged files and identities, test affected behavior, then commit only the task. Run the helper again. After the privacy checks pass, inspect every outgoing commit, message, file and binary in the reported range. Check for private data known only on other computers. Keep profiles local.
3. For the exact reviewed range run `python3 -I -B "$helper" --publish BASE TIP` with the two full commit IDs. Verify the shared branch matches GitHub. Never force, skip protection or publish unrelated work. Keep local commits pending if access, validation or review fails.

## Theme imports

Keep the picker usable without a bundled catalog. Test with synthetic themes only. Never copy user collections into the source, builds or tests.
