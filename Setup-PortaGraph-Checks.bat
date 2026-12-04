@echo off
setlocal
cd /d "%~dp0"
where docker >nul 2>nul
if errorlevel 1 (
  echo Docker Desktop is required. Install it and enable Linux containers.
  pause
  exit /b 1
)
docker info >nul 2>nul
if errorlevel 1 (
  echo Start Docker Desktop, wait until the engine is ready, and run this file again.
  pause
  exit /b 1
)
node scripts/prepare-runner.mjs
if errorlevel 1 (
  echo Checker image build failed. See the error above.
  pause
  exit /b 1
)
echo Repository checkers are ready. Start PortaGraph normally.
pause
