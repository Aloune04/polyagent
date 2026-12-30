@echo off
rem Starts Polyagent with the Node and pnpm installed by installer.cmd (ADR-0066).
rem Options are those of "pnpm demarrer" (--aide).
chcp 65001 >nul
setlocal
if defined POLYAGENT_INSTALL_HOME (set "PA=%POLYAGENT_INSTALL_HOME%") else (set "PA=%LOCALAPPDATA%\Polyagent")
if exist "%PA%\node\node.exe" set "PATH=%PA%\node;%PATH%"
if exist "%PA%\bin" set "PATH=%PA%\bin;%PATH%"
cd /d "%~dp0.."
title Polyagent
call pnpm demarrer %*
if errorlevel 1 pause
