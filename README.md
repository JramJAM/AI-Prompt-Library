# JAM AI Prompt Library

A Windows prompt and story library with a browser interface and an offline desktop app. Both modes share the same local library by default. See the [application guide](App/README.md) for editing, version history, backups and optional Tailscale access.

**Private source repository** [JramJAM/JAM-AI-Prompt-Library](https://github.com/JramJAM/JAM-AI-Prompt-Library) · **Branch** `main`

## Set up another Windows computer

Install Git for Windows, GitHub CLI (`gh`) and Codex. Sign into GitHub with the account that has access to the private repository. Skip login if `gh auth status` already shows the correct account. From a parent directory in PowerShell, run these commands once.

```powershell
gh auth login --hostname github.com --git-protocol https --web
gh repo clone JramJAM/JAM-AI-Prompt-Library "JAM AI Prompt Library"
Set-Location "JAM AI Prompt Library"
git status --short --branch
```

Open the cloned **project root** in Codex so it reads [AGENTS.md](AGENTS.md). A normal clone tracks `origin/main`. Keep GitHub authentication in the local credential manager. The app itself requires no GitHub login, API keys or configuration file.

## Choose how to run it

### Browser

Install Node.js 22 or newer and use a modern browser. Double-click **Start AI Prompt Library.cmd**, or run the server from the project root and visit [the local library](http://127.0.0.1:8765/).

```powershell
node --version
node .\App\server.mjs
```

The server binds to loopback. **End** stops it. The app uses Node built-ins and browser modules, with no npm install step or npm lockfile. Tailscale is optional and must be configured separately on a host you trust.

### Offline desktop

On Windows x64, use Windows PowerShell 5.1 and the .NET Framework 4.x x64 C# compiler. From a fresh clone run the following once with internet access.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\App\tools\Restore-Desktop.ps1
& ".\AI Prompt Library Offline.exe"
```

The [restore script](App/tools/Restore-Desktop.ps1) downloads a pinned Electron release, checks its SHA-256 digest and compiles the launcher. [package.json](App/desktop/package.json) defines the desktop entry point. The runtime and executable are generated locally. After setup, the executable runs without Node.js, a web server or an internet connection. Rerun the script after launcher changes. If it reports a different or incomplete runtime, close the app and move that runtime aside before restoring.

## What follows you between computers

Codex handles source synchronization during development tasks. It checks status and fetches before editing, fast-forwards when safe, tests changes, reviews outgoing commits, and pushes completed work to the verified private repository. The [PowerShell helper](App/tools/Sync-Project.ps1) compares local and remote commit IDs. There is no background watcher. Let a task finish syncing before switching PCs. Uncommitted work and offline commits stay on their original computer until successfully published there.

A network or sign-in failure leaves local commits intact for retry on the next task. If both PCs have independent commits or incoming edits overlap local work, Codex keeps both versions and reports the conflict. It never force-pushes or resets your work. Keep the repository private. A changed repository identity or visibility blocks routine sync.

| Stays on each PC | How to handle it |
| --- | --- |
| Prompts, templates, stories, folders, categories and histories in `App/data/library.json` | Use **Export** and transfer the JSON privately, outside this repository. **Import** on the other PC and choose **Merge** to retain existing entries. Back up before using **Replace**. |
| Desktop profile, drafts, browser storage, preferences and logs | These belong to the local desktop or browser profile. Save drafts before switching. |
| Credentials, local configuration, build outputs and Electron runtime | Sign in and restore locally on each PC. Keep backups and custom data paths outside the checkout. |

A new library starts with six sample prompts. GitHub does not back up your personal library. For shared live data, the [application guide](App/README.md) describes optional browser access to a single running host.

## Development checks

Use `node --check` on changed JavaScript modules. Test saving a prompt, adding a story step and reloading with disposable data. For desktop changes, restore and launch the app in an isolated checkout. Check `git status --short --branch` afterward.

The optional process environment variable `PROMPT_LIBRARY_DATA` selects a private data directory for either mode. `PROMPT_LIBRARY_PORT` changes the port for `node .\App\server.mjs`. The double-click browser launcher expects port 8765. Use a separate free port and an empty directory outside the project for tests. Close test processes and remove temporary data afterward.
