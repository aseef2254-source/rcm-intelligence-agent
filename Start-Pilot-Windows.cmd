@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Install Node.js from https://nodejs.org/ and then open this file again.
  pause
  exit /b 1
)
node scripts\pilot.mjs %*
if errorlevel 1 pause
