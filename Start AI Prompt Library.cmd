@echo off
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0App\Start AI Prompt Library.ps1"
if errorlevel 1 pause
