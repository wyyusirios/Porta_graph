@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is required. Install Node.js 24 LTS or newer and run this file again.
  echo https://nodejs.org/
  pause
  exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
  echo npm was not found. Reinstall Node.js LTS with npm enabled.
  pause
  exit /b 1
)

node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 24 ? 0 : 1)"
if errorlevel 1 (
  echo Node.js 24 LTS or newer is required. Install Node.js LTS and try again.
  pause
  exit /b 1
)

rem Installs backend\node_modules and frontend\node_modules when missing or outdated,
rem and creates backend\.env from backend\.env.example.
node scripts\ensure-deps.mjs
if errorlevel 1 (
  pause
  exit /b 1
)

node scripts\start-local.mjs
if errorlevel 1 (
  echo PortaGraph could not start. See the message above.
  pause
  exit /b 1
)
exit /b 0
