@echo off
setlocal
cd /d "%~dp0" || exit /b 1
set "ELECTRON_RUN_AS_NODE="
if not exist "node_modules\electron\dist\electron.exe" (
  call npm.cmd ci --no-audit --no-fund || goto failed
  node node_modules\electron\install.js || goto failed
)
if not exist "dist\ui\hub\index.html" call npm.cmd run build || goto failed
if not exist "bin\ak-cap.exe" call npm.cmd run build:native || goto failed
start "" "node_modules\electron\dist\electron.exe" . --hub
exit /b 0
:failed
pause
exit /b 1
