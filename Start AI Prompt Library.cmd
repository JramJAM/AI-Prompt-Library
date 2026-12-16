@echo off
setlocal DisableDelayedExpansion
if exist "%~dp0src\Start AI Prompt Library.ps1" goto checkout
set "script=%~dp0App\Start AI Prompt Library.ps1"
if not exist "%script%" set "script=%~dp0Start AI Prompt Library.ps1"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%script%" %*
if errorlevel 1 pause
exit /b %errorlevel%

:checkout
if not defined PROMPT_LIBRARY_DATA if exist "%~dp0App\data\" set "PROMPT_LIBRARY_DATA=%~dp0App\data"
if not defined PROMPT_LIBRARY_DATA set "PROMPT_LIBRARY_DATA=%LOCALAPPDATA%\JAM AI Prompt Library\Development"
if /i "%~1"=="-Desktop" goto desktop
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0src\Start AI Prompt Library.ps1" %*
exit /b %errorlevel%

:desktop
set "launcher=%~dp0dist\windows\JAM AI Prompt Library\AI Prompt Library Offline.exe"
if not exist "%launcher%" (
    echo Build the Windows desktop with tools\Build-Portable.ps1 -WorkingTree -StageOnly first.
    exit /b 1
)
start "" "%launcher%"
