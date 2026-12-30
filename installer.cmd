@echo off
rem Double-click to install Polyagent on Windows (ADR-0066): runs scripts\installer.ps1.
rem Options: installer.cmd -Oui -SansClaude -SansRaccourci
chcp 65001 >nul
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\installer.ps1" %*
set CODE=%ERRORLEVEL%
echo.
pause
exit /b %CODE%
