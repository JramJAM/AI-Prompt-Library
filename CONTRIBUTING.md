# Contributing to JAM AI Prompt Library

Work on a branch from current `main`. Use Node.js 22 or newer. No Codex account, owner sync tools or real library are needed. See [development and packaging](docs/Development.md) for platform prerequisites and complete commands.

## Start with a clean checkout

1. Run `node tools/prepare.mjs` at the repository root. Repeat after editing source or pulling changes. Windows desktop development also requires the [desktop restore step](docs/Development.md#windows-build-and-test).
2. Edit the shared frontend in `src/public/`, the Node modules in `src/`, Electron in `src/desktop/` or GTK in `src/linux/`. Update the asset list, preparation script and relevant builders together when adding files.
3. The preparation script refreshes named runtime files under `App/`. Never remove the directory. It can contain a personal library, recovery copies and a browser profile. The catalog and Electron package manifest stay at their approved JSON paths. Keep the Windows setup and privacy tools under `App/tools/`.
4. For manual tests, set `PROMPT_LIBRARY_DATA` to a new temporary directory, choose an unused port and use a separate browser profile. On Linux also isolate the XDG directories. Close your test processes before removing the temporary profile.

## Check your work

Run `node --test tests/*.test.mjs` and `node tests/ui.mjs` with the [Playwright setup](docs/Development.md#linux-desktop-and-browser). Use the Windows packaging tests and Linux launcher and GTK checks for the affected platforms. The [staging commands](docs/Development.md#stage-a-runnable-application) produce independent application folders. Never distribute a working copy of `App/`.

## Submit a pull request

Review the diff, run `git diff --check` and follow the [privacy checks](docs/Development.md#portable-privacy-checks). Exclude personal content, exports, credentials, machine details and generated files. Open a pull request against `main` explaining what changed, how to reproduce it and which tests ran. Use synthetic examples for images. Maintainers handle screenshot approvals and release publication.
