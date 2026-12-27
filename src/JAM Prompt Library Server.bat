@echo off
REM SPDX-FileCopyrightText: 2026 JramJAM
REM SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
setlocal DisableDelayedExpansion
set "ELECTRON_RUN_AS_NODE=1"
"%~dp0app\desktop\runtime\electron.exe" "%~dp0app\server.mjs" --foreground
if errorlevel 1 (
    echo Check that the full app folder is beside this launcher and the port is available.
    pause
    exit /b 1
)
exit /b 0
