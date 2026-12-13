@echo off
setlocal
set "script=%~dp0App\Start AI Prompt Library.ps1"
if not exist "%script%" set "script=%~dp0Start AI Prompt Library.ps1"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%script%" %*
if errorlevel 1 pause
