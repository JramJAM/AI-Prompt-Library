@echo off
REM SPDX-FileCopyrightText: 2026 JramJAM
REM SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
setlocal DisableDelayedExpansion
if exist "%~dp0src\Start JAM Prompt Library.ps1" goto checkout
set "script=%~dp0app\Start JAM Prompt Library.ps1"
if not exist "%script%" set "script=%~dp0Start JAM Prompt Library.ps1"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%script%" %*
if errorlevel 1 pause
exit /b %errorlevel%

:checkout
if not defined PROMPT_LIBRARY_DATA if exist "%~dp0App\data\" set "PROMPT_LIBRARY_DATA=%~dp0App\data"
if not defined PROMPT_LIBRARY_DATA set "PROMPT_LIBRARY_DATA=%LOCALAPPDATA%\JAM AI Prompt Library\Development"
if /i "%~1"=="-Desktop" goto desktop
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0src\Start JAM Prompt Library.ps1" %*
exit /b %errorlevel%

:desktop
set "PROMPT_LIBRARY_DEV_SOURCE=%~dp0src"
set "launcher=%~dp0dist\windows\JAM Prompt Library\JAM Prompt Library.exe"
if not exist "%launcher%" (
    echo Build the Windows desktop with tools\Build-Portable.ps1 -WorkingTree -StageOnly first.
    exit /b 1
)
start "" "%launcher%"
