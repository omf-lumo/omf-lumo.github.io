@echo off
rem Lumo: double-click to open Lumo on this computer.
rem Downloads the newest launcher from the Lumo Guide's site and runs it with Node.js.
setlocal
title Lumo
set "LUMO_HOME=%LOCALAPPDATA%\Lumo"
if not exist "%LUMO_HOME%" mkdir "%LUMO_HOME%"

where node >nul 2>nul
if errorlevel 1 (
  echo Lumo needs Node.js. Install it from OMF Self Service, then open Lumo again.
  echo.
  pause
  exit /b 1
)

rem The newest launcher; the last one downloaded if the site can't be reached
curl.exe -fsSL --max-time 30 -o "%LUMO_HOME%\lumo.mjs.download" "https://omf-lumo.github.io/lumo/lumo.mjs"
if not errorlevel 1 move /y "%LUMO_HOME%\lumo.mjs.download" "%LUMO_HOME%\lumo.mjs" >nul
if exist "%LUMO_HOME%\lumo.mjs.download" del "%LUMO_HOME%\lumo.mjs.download"
if not exist "%LUMO_HOME%\lumo.mjs" (
  echo Lumo couldn't download its launcher. Check your connection, then open Lumo again.
  echo.
  pause
  exit /b 1
)

rem Trust the certificates Windows trusts, as OneMain's network needs, where this Node can
set "LUMO_FLAGS="
node --use-system-ca -e "" >nul 2>nul && set "LUMO_FLAGS=--use-system-ca"
if defined HTTPS_PROXY node --use-env-proxy -e "" >nul 2>nul && set "LUMO_FLAGS=%LUMO_FLAGS% --use-env-proxy"

node %LUMO_FLAGS% "%LUMO_HOME%\lumo.mjs" %*
if errorlevel 1 (
  echo.
  pause
)
