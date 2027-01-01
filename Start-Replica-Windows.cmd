@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Install Node.js from https://nodejs.org/ first, then read docs\PILOT_GUIDE.md for Playwright and Chromium setup.
  pause
  exit /b 1
)
node scripts\pilot.mjs --attach %*
if errorlevel 1 pause
