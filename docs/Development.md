# Building and checking JAM Prompt Library

## GitHub Actions

**Verify and package** runs on main pushes, pull requests to main, Tuesday mornings
UTC and manual dispatch. Use **Run workflow** for a development build. Inspect
the checksums and test logs in the run. The temporary packages expire with
the runners. No development downloads, Actions artifacts or build caches are
configured. Every job requires the original repository ID, public visibility
and an explicit false private flag. Keep these checks on any new jobs.

Weekly and manual runs also rehearse source delivery and report available
action, Electron, Playwright and actionlint updates. Active npm advisories for
the pinned Electron or Playwright packages fail the dependency check.
Review changes before updating pins, licenses, hashes and the source companion.
CodeQL results appear in GitHub code scanning. Review open alerts before tagging.

Only an explicitly authorized new eight-digit date tag at the reviewed main
tip starts publication. Finish the release review below before pushing it.
The workflow tests both platforms, compares the uncompressed Linux tar with
the native test result, retains the tested Windows ZIP, checks the corresponding
source and applies the FFmpeg patches. It downloads and verifies all draft
assets before publishing and checks them again afterwards. GitHub asset names
use dots for spaces and the download labels preserve the intended filenames.
Existing drafts and releases require review. Follow the recovery procedure
below for same-day replacements. Manual runs never publish.

## Prepare the checkout

Use Node.js 22 or later. The root launchers read `src/` for Linux and the Windows browser. The Windows desktop launcher uses the standalone build in `dist/windows/`. The old preparation step is retired.

- Run `JAM Prompt Library Server.cmd` from the project root to start or reuse the local server and open the default browser. Pass `-NoBrowser` to skip opening the browser. The portable browser command remains `app/Start JAM Prompt Library.cmd`.
- On Windows, `JAM Prompt Library Server.cmd` and `JAM Prompt Library Offline.cmd` share `%LOCALAPPDATA%\JAM AI Prompt Library\Development`. An explicit `PROMPT_LIBRARY_DATA` takes priority. For compatibility, a checkout that still has `App/data` continues using that profile ahead of the new default.
- To move an older checkout profile, close the browser server and desktop. Verify a private backup of the complete `App/data` including the desktop profile. Copy it into the new location only if that location is unused. Compare all files before moving the older runtime and matching EXE to private storage. If both profiles already contain data, keep them separate and select the intended folder explicitly.
- In the portable Windows folder, run `JAM Prompt Library.exe` for the offline desktop or `JAM Prompt Library Server.bat` for the server alone. Both use `app/data` by default. The batch file uses the bundled runtime and prints the local address (normally `http://127.0.0.1:8765/`). Open it manually if needed. Press Ctrl+C in the console to stop the server. Set `PROMPT_LIBRARY_PORT` to choose another port. Never replace a build until you have checked it for personal data. For an upgrade, extract to a fresh folder and copy the complete previous `App/data` into the unused `app/data` location with both copies closed. Verify your library before retiring the previous copy. Linux retains its XDG locations.

The desktop checks for a matching server on the configured port without starting one. **Start Server** launches the loopback server as an independent background process. Closing the desktop leaves the server running, whether started from the desktop or the launcher. Reopen the desktop and choose **Stop Server** to stop browser access while you continue editing. With port 0, the desktop remembers its chosen port in the profile’s state directory. In a browser, **Stop Server** keeps the tab open. Restart from the desktop or launcher and select **Reconnect**.

## Stage a runnable application

Use a new destination each time. The builders refuse to replace an existing application. Run these commands from the checkout root for a local preview. For a release use the reviewed archive procedures below.

Windows PowerShell

```powershell
New-Item -ItemType Directory -Force dist/windows | Out-Null
powershell.exe -NoProfile -ExecutionPolicy Bypass -File tools/Build-Portable.ps1 -WorkingTree -StageOnly -OutputDirectory dist/windows
```

Linux

```sh
mkdir -p dist/linux
python3 -IB tools/build-linux.py dist/linux --stage
```

Each platform folder contains `JAM Prompt Library/`. On Linux, only `jam-prompt-library` and `app/` belong at that level. Keep the offline guide at `app/README.md` and its images under `app/docs/screenshots/` in both staged builds and archives. Do not copy a personal profile into a build. Windows defaults to a separate library in each copy. Linux uses the user's XDG locations, so always set temporary data and XDG paths when testing.

## Linux desktop and browser

After upgrading from JAM AI Prompt Library, run `./jam-prompt-library --install` in the new folder to update an existing menu shortcut. The desktop ID, XDG directories, draft keys and backup format stay the same so saved work remains accessible. On Windows the development profile and taskbar ID also keep their original names.

Tested on x86-64 Linux (Ubuntu 24.04 base) with Python 3.12, PyGObject 3.48, GTK 4.14, WebKitGTK 2.52 (API 6.0), libsoup 3.4 and Node.js 24.22.3. Use Node 22+ and system Python 3.9+ with GTK 4.10+ and current WebKitGTK. Package names vary by distribution. On Ubuntu 24.04, use `python3-gi`, `gir1.2-gtk-4.0` and [`gir1.2-webkit-6.0`](https://packages.ubuntu.com/noble/gir1.2-webkit-6.0) including Soup 3. Your distribution’s Node package may be too old. Use a [supported Node.js binary](https://nodejs.org/en/download) or pass `--node` with an absolute executable path. The launcher probes PATH, user and system locations and an existing ChatGPT Node runtime if available. It downloads nothing.

- `./jam-prompt-library` opens a [GTK application](https://docs.gtk.org/gtk4/class.Application.html) and a sandboxed [WebKitGTK network session](https://webkitgtk.org/reference/webkit2gtk/2.39.91/migrating-to-webkitgtk-6.0.html). GTK handles activation, sizing, shortcuts and file dialogs. The compositor places the window. The offline window uses `library://offline/` and a private pipe to `app/linux/bridge.mjs`. The bridge and Windows Electron share the asset allowlist, storage API, worker and frontend. `--browser` dispatches through GIO or xdg-open. Leave Tailscale configuration to the user.
- Use the [XDG base directories](https://specifications.freedesktop.org/basedir/latest/) with the suffix `jam-ai-prompt-library`. Data holds the library, backups and WebKit profile including local storage for settings and drafts. State holds window bounds and server errors. Cache holds WebKit cache. No additional settings file is required. Both modes use the same [Linux abstract socket](https://nodejs.org/api/net.html#ipc-support) lock on the local machine. Use export/import across devices. Do not share a live file across hosts.
- To test manually, use a fresh temporary directory for `PROMPT_LIBRARY_DATA` and separate XDG data, config, state and cache roots. Set `PROMPT_LIBRARY_PORT=0` for a free browser port and isolate the browser profile. Leave system security and the user's desktop settings intact. Verify activation twice, close normally, reopen and check the saved state. Use `--install` and `--uninstall` only under a disposable XDG data root for tests. Remove the temporary profile after all windows and workers exit.

Run the following from the root with Node and Playwright 1.62.1 available. Install the matching sandboxed Chromium headless shell with the Playwright CLI (`playwright install chromium --only-shell`) in an isolated development environment. No runtime npm packages are needed.

```sh
node --test tests/*.test.mjs
node tests/ui.mjs
python3 -IB tests/test_linux_launcher.py -v
python3 -IB tests/linux_desktop.py
env -u DISPLAY GDK_BACKEND=wayland python3 -IB tests/linux_desktop.py
GDK_BACKEND=x11 python3 -IB tests/linux_desktop.py
```

The GTK test needs a graphical session. It uses a temporary library, simulated file selections, real WebKit edits, native export writes and a fresh process to check preferences. On Wayland or WSLg, run both explicit backend checks above. Confirm that the Wayland run prints `GdkWaylandDisplay` during editing, sidebar reconnection and reopening. The X11 run prints `GdkX11Display` and exercises XWayland in these sessions. Record standalone Xorg and multi-monitor results separately. Chromium simulates clipboard writes and appearance changes. Check a real clipboard on an isolated display. Run Windows-only tests on Windows.

## Linux package

From the root, run `python3 -IB tools/build-linux.py OUTPUT_DIRECTORY` using an existing directory outside the checkout. For the exact reviewed HEAD append `--reviewed-head "$(git rev-parse HEAD)"`. This creates `JAM Prompt Library-Linux.tar.gz` from the application allowlist, with the executable launcher, shared source, Linux host, icon, manual and referenced images. It contains no system libraries, Node, Python, Electron or other third-party runtimes. The builder verifies the archive and prints SHA-256. Keep previews private.

Extract to a fresh folder and check the launcher, menu entry, offline edits and browser server. Move it to a different path including spaces and Unicode, register the shortcut again and verify the same synthetic library and preferences reopen. Keep Windows distribution and runtime notices separate.

## Windows build and test

Use Windows x64 with Windows PowerShell 5.1, the 64-bit .NET Framework 4.x C# compiler, Git and Node.js 22 or later. Run commands from the project root. Use a fresh checkout in a short, writable path for a release build. The app has no npm runtime dependencies.

1. Run the [Windows staging command](#stage-a-runnable-application) to build the launcher and icon. It downloads the [official Electron 45.6.1 Windows x64 ZIP](https://github.com/electron/electron/releases/tag/v45.6.1) when required. Add `-ElectronArchive` followed by the local path to that ZIP to build offline. The script checks the archive's SHA-256, then checks all extracted files before installing. It also checks an existing runtime and stops if it differs.
2. Run `node --test tests/*.test.mjs`. For full packaging tests, set `PROMPT_LIBRARY_ELECTRON_ARCHIVE` in the test process to the absolute path of the official ZIP. Without that file the tests skip building and extracting the large runtime.
3. Run `node tests/ui.mjs` with Microsoft Edge and Playwright available to Node. This was tested with Playwright 1.62.1 and Node 24.22.3. Playwright is a development dependency only. The tests use temporary profiles, a separate port and synthetic libraries. Use `--screenshots` only when intentionally refreshing the public manual. Inspect every image before staging it.
4. For additional manual testing, point `PROMPT_LIBRARY_DATA` to a fresh private test directory and set `PROMPT_LIBRARY_PORT` to an unused local port. Use an isolated browser profile. Close both applications and remove only the test directories that you created.

## Portable privacy checks

On Linux, the pinned scanner checks `App/data` and `PROMPT_LIBRARY_DATA`. Run checks for an existing override first if present. In a separate shell for Git and privacy commands only, include the normal Linux library in the same checks, hooks and synchronization.

```sh
case "$XDG_DATA_HOME" in
  /*) export PROMPT_LIBRARY_DATA="$XDG_DATA_HOME/jam-ai-prompt-library" ;;
  *) export PROMPT_LIBRARY_DATA="$HOME/.local/share/jam-ai-prompt-library" ;;
esac
```

Never use that shell for launches or tests. The shared synchronization tool pins the scanner checksum. Review new captures under `docs/screenshots/review/` locally. Moving a new image into the public manual requires coordinated approval of the new blob ID and shared scanner pin.

The Git checks work independently of the Windows desktop build. Use Python 3.9 or newer, Git and a complete checkout. From the repository root run the following commands. On Windows substitute your installed Python executable for `python3` and retain the existing PowerShell checks during synchronization.

```sh
python3 -I -B tests/test_linux_privacy.py -v
python3 -I -B tools/linux_privacy.py --staged
python3 -I -B tools/linux_privacy.py --range origin/main..HEAD
```

- The first command creates disposable repositories and synthetic libraries. On Windows also run `node --test tests/privacy.test.mjs` to exercise the PowerShell scanner.
- The staged check inspects the Git index. The range check inspects each outgoing commit, including messages, identities, paths and file contents. Use `--range HEAD` to scan the complete history. Use the shared sync helper to verify the GitHub destination and publish only the reviewed commit.
- Local comparisons read prompt and template histories, including Trash, and story steps from legacy `App/data`, the staged Windows profile, the development and recovery profiles under `LOCALAPPDATA` when available, and any explicit `PROMPT_LIBRARY_DATA`. Only the original sample prompts and templates are exempt. Never expose local values in logs. When a library is absent, ignored files, exports, binary files and common secret patterns are still checked. Text that exists only on another computer cannot be matched locally. Review every outgoing change.
- Stop on an unreadable library, an incomplete checkout or an unexpected file. Preserve damaged files for recovery. Before adding a screenshot, inspect its pixels and metadata for private content. Register the exact reviewed path and `git hash-object` ID in the scanner, retaining previously approved images for history checks.

## Make a portable Windows ZIP

Choose an existing empty directory outside the checkout. In PowerShell, set `$outputDirectory` to its full path. To test a work in progress, use `-WorkingTree` in place of `-ReviewedHead $reviewed`. Keep previews private. For a release candidate, check the owner, destination, branch, full commit, history, files and notices first.

```powershell
$reviewed = git rev-parse HEAD
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\tools\Build-Portable.ps1 -ReviewedHead $reviewed -OutputDirectory $outputDirectory
```

The builder accepts the same optional `-ElectronArchive` as setup. It reads the exact revision with Git, builds in a new folder, checks every ZIP entry against the selected files, reports a SHA-256 and refuses to overwrite an existing ZIP. It makes no changes to GitHub or tags.

For the automated Windows launch and upgrade check, set `PROMPT_LIBRARY_ELECTRON_ARCHIVE` and make Playwright available as above. Run `node tests/portable.mjs <previous-commit> <reviewed-commit>` using full, trusted commit IDs from this project. Leave off the second ID only for a working-tree preview. This opens the extracted executable, tests repeated launches and relocation, then runs the older application source with the packaged runtime and copies its synthetic profile into the update. It removes the test ZIP and profiles. Test a previous published distribution separately when available.

For publication, set `$previous` to the previous trusted commit and pass an empty directory outside the checkout as the third argument. This retains the exact ZIP after all checks pass and verifies its SHA-256. Use a separate empty folder for the source companion. Upload the tested copy without rebuilding it.

```powershell
node tests/portable.mjs $previous $reviewed $outputDirectory
```

- `JAM Prompt Library-YYYYMMDD.zip` contains one `JAM Prompt Library` folder with `JAM Prompt Library.exe`, `JAM Prompt Library Server.bat` and `app`. Use the intended filenames as asset labels. Check the filenames GitHub assigns and use the resulting download URLs in the release notes.
- The browser scripts, shared modules, runtime, licenses, manual and linked screenshots are inside `app`. Add new runtime files to the builder and its tests together. Keep profiles, libraries, backups, exports, logs, tests and build tools out.
- Extract the complete candidate to a fresh location. Inspect every path and configuration, check offline images in `app/README.md`, and start the actual launcher. Exercise both modes with isolated data, then move the extracted folder and repeat. For upgrades use an isolated previous release, retain an untouched copy, close both modes and copy the old `app/data` to the fresh package. Check saved entries, versions, stories, preferences, recovery and clean defaults. Keep browser preferences on the same test origin and profile.

## Prepare the FFmpeg source companion

From the reviewed checkout, run the following command on the same local date as the application build. Use an empty output folder outside the project. It needs internet access and Git for Windows. The archive pins were tested with Git 2.56.1.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\tools\Prepare-RuntimeSource.ps1 -OutputDirectory $outputDirectory
```

The helper fetches only the two pinned upstream revisions into temporary bare repositories. It verifies both tree IDs and the SHA-256 of both TAR files. It creates `JAM Prompt Library-YYYYMMDD-FFmpeg-source.zip` with the FFmpeg sources, Electron patch series, license and build references. Extract the TAR files separately and verify that all five patches apply in the recorded order. Keep this companion separate from the application ZIP. It covers the FFmpeg component and its Electron changes. It does not build Chromium or reproduce the vendor's DLL.

## Before any requested publication

1. Confirm that the checked revision is the reviewed public `JramJAM/Prompt-Library` main tip. Use the local calendar date in `YYYYMMDD` for both tag and title. Check local tags, remote tags and the release first. Stop on an unexplained collision.
2. Preserve the runtime notices and [component references](../src/ThirdParty.md). For a runtime change, check the official asset digest and rebuild the file digest over the ordinally sorted lines `SHA256 relative/path` using uppercase hashes, UTF-8 and LF separators without a final newline. Recheck component versions, licenses, redistribution rights and source obligations.
3. Before distributing binaries, verify the matching source and build materials for all components that require them. In particular, use the FFmpeg revision, Electron patch series and release build configuration identified in the notice. Supply the reviewed corresponding source alongside the binary on the same download site, or an applicable compliant alternative. Include the source link and attribution in the release notes. The portable builder creates the application ZIP only. Hold publication until this review and source delivery are complete. See the [FFmpeg compliance checklist](https://ffmpeg.org/legal.html).
4. Compare the previous distinct release with the reviewed commit. Describe changes, upgrades, prerequisites, exact files, extraction and known limitations in plain English. For a same-day update, keep the verified release URL, date and unrelated assets. Save the previous tag references and object, release details, notes, asset metadata, original ZIP and checksum privately. Recheck for changes immediately before replacing anything. Use a conditional update for the matching tag and replace only the intended asset. Follow the global recovery procedure on failure.
5. Verify the published tag target, title, notes, download, filename and checksum before removing recovery materials. Keep the tested package through verification. Remove temporary files after testing and report any remaining limitations.

## Checking theme imports

The toolbar shows the current appearance. Click the sun or moon to switch linked variants or choose the opposite manual mode. Right-click or Shift-click to return to System Default. Check the accessible names, live system changes, reduced motion and contrast priority. A change should also reach the detached sidebar without disturbing a draft.

The builders copy the tracked development input `src/assets/JAM Themes.json.in` byte for byte to the editable `app/assets/JAM Themes.json`. The desktop and server read that file and `User Themes.json` in their shared data folder at startup and on every picker open. There is no fallback catalog. Old combined files and custom selections stay untouched and inactive. Each profile remembers its new choice in `prompt-library.appearance.v3`. Earlier standard light and dark choices still work.

Open **Color themes** on each platform. Check the alphabetic order, five swatches and fixed Travel journal sample. Use Tab and Space to preview the opposite mode on a card. The selection stays unchanged until you activate the card. Use the arrows, Home and End to select cards. Check Enter, Space, Done, Escape and narrow layouts. Preview overrides last until a mode change or the next opening.

In **Add/remove themes**, import a standalone theme and a collection. Include [schema-2 examples](../tests/themes.mjs), duplicate IDs and invalid files. Export a single theme, a pair together and separately, then the whole collection. Verify the Source field, original order, extension data and reciprocal links. Removing the active variant restores System Default. Reopen after removal and after clearing the list. An explicit import of the bundled file restores missing variants.

The first successful import creates `User Themes.json`. Personal IDs take priority regardless of case. Deleting a row edits its owning file, including the installed defaults. Test replacement, clearing, conflicts, damaged files and permissions with disposable packages only. The UI tests copy the application code to a temporary installation, supply a disposable catalog and set `PROMPT_LIBRARY_DATA` to a private test directory. Never use a live profile for these tests.

## Corresponding source for releases

Build both packages from the same reviewed commit. Each packaged manual links to its exact GitHub source ZIP. Before publication, download that ZIP and verify it includes LICENSE, the launcher sources, assets, and all build and installation scripts from the reviewed tree. Put the same direct link beside the binary downloads in the release notes. Keep the matching source available for as long as the binaries are offered. If the archive is unavailable or incomplete, hold publication. Supply the separate FFmpeg source companion and retain runtime notices as described above.
