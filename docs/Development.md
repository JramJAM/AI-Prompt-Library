# Building and checking JAM AI Prompt Library

## Build and test

Use Windows x64 with Windows PowerShell 5.1, the 64-bit .NET Framework 4.x C# compiler, Git and Node.js 22 or later. Run commands from the project root. Use a fresh checkout in a short, writable path for a release build. The app has no npm runtime dependencies.

1. Run `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\App\tools\Restore-Desktop.ps1` to build the launcher and icon. It downloads the [official Electron 45.6.1 Windows x64 ZIP](https://github.com/electron/electron/releases/tag/v45.6.1) when required. Add `-ElectronArchive` followed by the local path to that ZIP to build offline. The script checks the archive's SHA-256, then checks all extracted files before installing. It also checks an existing runtime and stops if it differs.
2. Run `node --test tests/*.test.mjs`. For full packaging tests, set `PROMPT_LIBRARY_ELECTRON_ARCHIVE` in the test process to the absolute path of the official ZIP. Without that file the tests skip building and extracting the large runtime.
3. Run `node tests/ui.mjs` with Microsoft Edge and Playwright available to Node. This was tested with Playwright 1.62.1 and Node 24.22.3. Playwright is a development dependency only. The tests use temporary profiles, a separate port and synthetic libraries. Use `--screenshots` only when intentionally refreshing the public manual. Inspect every image before staging it.
4. For additional manual testing, point `PROMPT_LIBRARY_DATA` to a fresh private test directory and set `PROMPT_LIBRARY_PORT` to an unused local port. Use an isolated browser profile. Close both applications and remove only the test directories that you created.

## Portable privacy checks

The Git checks work independently of the Windows desktop build. Use Python 3.9 or newer, Git and a complete checkout. From the repository root run the following commands. On Windows substitute your installed Python executable for `python3` and retain the existing PowerShell checks during synchronization.

```sh
python3 -I -B tests/test_linux_privacy.py -v
python3 -I -B tools/linux_privacy.py --staged
python3 -I -B tools/linux_privacy.py --range origin/main..HEAD
```

- The first command creates disposable repositories and synthetic libraries. On Windows also run `node --test tests/privacy.test.mjs` to exercise the PowerShell scanner.
- The staged check inspects the Git index. The range check inspects each outgoing commit, including messages, identities, paths and file contents. Use `--range HEAD` to scan the complete history. Use the shared sync helper to verify the GitHub destination and publish only the reviewed commit.
- Local comparisons read prompt and template histories, including Trash, and story steps from `App/data/library.json` and the folder specified by `PROMPT_LIBRARY_DATA`, if present. Only the original sample prompts and templates are exempt. Never expose local values in logs. When a library is absent, ignored files, exports, binary files and common secret patterns are still checked. Text that exists only on another computer cannot be matched locally. Review every outgoing change.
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

- `JAM AI Prompt Library-YYYYMMDD.zip` contains one `JAM AI Prompt Library` folder with `AI Prompt Library Offline.exe` and `App`. Use the intended filenames as asset labels. Check the filenames GitHub assigns and use the resulting download URLs in the release notes.
- The browser scripts, shared modules, runtime, licenses, manual and linked screenshots are inside `App`. Add new runtime files to the builder and its tests together. Keep profiles, libraries, backups, exports, logs, tests and build tools out.
- Extract the complete candidate to a fresh location. Inspect every path and configuration, check offline images in `App/README.md`, and start the actual launcher. Exercise both modes with isolated data, then move the extracted folder and repeat. For upgrades use an isolated previous release, retain an untouched copy, close both modes and copy the old `App/data` to the fresh package. Check saved entries, versions, stories, preferences, recovery and clean defaults. Keep browser preferences on the same test origin and profile.

## Prepare the FFmpeg source companion

From the reviewed checkout, run the following command on the same local date as the application build. Use an empty output folder outside the project. It needs internet access and Git for Windows. The archive pins were tested with Git 2.56.1.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\tools\Prepare-RuntimeSource.ps1 -OutputDirectory $outputDirectory
```

The helper fetches only the two pinned upstream revisions into temporary bare repositories. It verifies both tree IDs and the SHA-256 of both TAR files. It creates `JAM AI Prompt Library-YYYYMMDD-FFmpeg-source.zip` with the FFmpeg sources, Electron patch series, license and build references. Extract the TAR files separately and verify that all five patches apply in the recorded order. Keep this companion separate from the application ZIP. It covers the FFmpeg component and its Electron changes. It does not build Chromium or reproduce the vendor's DLL.

## Before any requested publication

1. Confirm that the checked revision is the reviewed public `JramJAM/JAM-AI-Prompt-Library` main tip. Use the local calendar date in `YYYYMMDD` for both tag and title. Check local tags, remote tags and the release first. Stop on an unexplained collision.
2. Preserve the runtime notices and [component references](../App/ThirdParty.md). For a runtime change, check the official asset digest and rebuild the file digest over the ordinally sorted lines `SHA256 relative/path` using uppercase hashes, UTF-8 and LF separators without a final newline. Recheck component versions, licenses, redistribution rights and source obligations.
3. Before distributing binaries, verify the matching source and build materials for all components that require them. In particular, use the FFmpeg revision, Electron patch series and release build configuration identified in the notice. Supply the reviewed corresponding source alongside the binary on the same download site, or an applicable compliant alternative. Include the source link and attribution in the release notes. The portable builder creates the application ZIP only. Hold publication until this review and source delivery are complete. See the [FFmpeg compliance checklist](https://ffmpeg.org/legal.html).
4. Compare the previous distinct release with the reviewed commit. Describe changes, upgrades, prerequisites, exact files, extraction and known limitations in plain English. For a same-day update, keep the verified release URL, date and unrelated assets. Save the previous tag references and object, release details, notes, asset metadata, original ZIP and checksum privately. Recheck for changes immediately before replacing anything. Use a conditional update for the matching tag and replace only the intended asset. Follow the global recovery procedure on failure.
5. Verify the published tag target, title, notes, download, filename and checksum before removing recovery materials. Keep the tested package through verification. Remove temporary files after testing and report any remaining limitations.
