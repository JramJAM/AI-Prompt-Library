# JAM AI Prompt Library

These instructions apply to Codex development tasks in the owner's checkouts, including on other computers. The owner authorizes routine fetches, safe fast-forwards, local checkpoints, commits and automatic pushes of reviewed changes to **public JramJAM/JAM-AI-Prompt-Library on main** without further confirmation. Keep personal prompts and other library data private. Never publish elsewhere, change visibility or import files or history from another project.

## Before editing

1. Check `git status --short --branch`, the current branch, upstream and any staged, unstaged or untracked work. Preserve the user's files and index. Work from the repository root.
2. Run `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\App\tools\Sync-Project.ps1`. This verifies the public repository's identity and default branch, fetches main and fast-forwards when safe. Read any updated project instructions before continuing. Do not use a stale checkout if Git reports a conflict or divergence.
3. If commits are ahead from an earlier offline task, review and validate them as below, then retry publishing completed work automatically. Never send unreviewed commits. For a network or authentication outage, report that freshness is unverified, keep work and commits local, and retry when available or at the next task.
4. Check the Git identity before committing. In a fresh clone for the owner, use repository-local `user.name` of `JramJAM` and `user.email` of `49222146+JramJAM@users.noreply.github.com`. Keep personal email addresses out of commits. Do not change global settings.
5. A clean HEAD is the baseline. If eligible project edits already exist, preserve them in a separate reviewed local checkpoint before your edits. Preserve existing staging and keep unrelated, unfinished or sensitive work out of task commits and pushes. If that is impossible safely, preserve the work and explain the conflict.

## Development and privacy

- Keep commits focused and descriptive. Preserve useful rollback points. Prefer a revert commit for an approved rollback. No force-pushing, destructive resets, history rewrites, branch deletion, automatic stashing or discarding work.
- Inspect changed and untracked files before staging. Stage explicit paths or hunks. Review the complete staged diff, `git diff --cached --check`, and `git ls-files -ci --exclude-standard` before each commit. Update ignore rules for new local artifacts. Ignoring a path does not remove an already tracked copy.
- Never upload credentials, keys, tokens, personal details, private hostnames, library contents, exports, profiles, drafts, logs, builds or dependencies. Keep local configuration outside version control. Do not print secret values. If any outgoing history contains sensitive material, **stop before pushing** and explain remediation. Do not rewrite it on your own.
- Preserve application behavior, settings and data. Follow Windows personalization, native controls and typography, system light/dark mode, accent, transparency, contrast and accessibility. Support live updates. Do not add independent themes or hardcoded palettes unless explicitly requested.
- Test only with synthetic data in an isolated `PROMPT_LIBRARY_DATA` directory and a separate port for server tests. Clean up your own temporary files, directories and processes in a finally block, including after failures or interruption. Verify cleanup and report leftovers. Never clean the user's existing data or runtime.

## Theme integration

- Use the centralized semantic tokens in `App/public/style.css` for every new or changed screen, control, menu, dialog, notification and interaction state. Pair foreground, background, border and focus colors for each surface, including navigation and selected rows.
- `App/public/modern-color-schemes.json` is the only source of custom themes. Keep the entire collection in this one local file, loaded through `App/public/appearance.js` in both browser and offline desktop modes. Generate cards in file order. Never duplicate definitions, hardcode theme IDs or colors in components, derive extra shades, or depend on an external theme app.
- Keep System Default separate and active on fresh profiles. Preserve existing light/dark overrides, immediate switching, saved IDs, fallback for unavailable themes, live Windows updates in system mode, forced colors and reduced transparency. Test affected UI in both launch modes with System Default and representative light and dark custom themes. For catalog or token changes, check every theme and verify restoration of System Default.

## Finish every development task

1. Test affected behavior and check the diff. See [README.md](.github/README.md) for setup. Commit completed, validated changes locally with a descriptive message. Do not publish broken, incomplete or unrelated work.
2. Record the full HEAD with `$reviewed = git rev-parse HEAD`. Before displaying outgoing patches, run `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\App\tools\Check-LibraryPrivacy.ps1 -Head $reviewed -Base (git rev-parse origin/main)`. If the check fails, stop publication and report the problem without exposing private text. Inspect **every outgoing commit**, including intermediate files, messages and metadata, with `git log --format=fuller --stat -p origin/main..main`. Check for secrets, private data and unintended files. Confirm HEAD is unchanged afterward.
3. Automatically run `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\App\tools\Sync-Project.ps1 -ReviewedHead $reviewed`. This fetches again, repeats the library privacy check before pushing, verifies the exact public destination, pushes only the reviewed main revision when ahead, and verifies GitHub, origin/main and main agree. If a safe fast-forward brings new changes, revalidate the result.
4. For a rejected push, fetch again and inspect both sides. Retry only a safe fast-forward or a reviewed normal push. If histories diverge, work overlaps, the destination changes or privacy cannot be verified, stop syncing, preserve both versions and report what needs resolution. Never override a safety check. Retry network or authentication failures as described above.
5. Check `git status --short --branch` and `git rev-list --left-right --count main...origin/main` (expect two zeros). Report commit IDs, tests, synchronization status and any outstanding local work. Never claim a push succeeded without verification.
