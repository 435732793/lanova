@echo off
setlocal EnableExtensions DisableDelayedExpansion

where node.exe >nul 2>&1
if errorlevel 1 goto :node_required
where npm.cmd >nul 2>&1
if errorlevel 1 goto :node_required
node -e "const [major, minor] = process.versions.node.split('.').map(Number); process.exit(major > 22 || (major === 22 && minor >= 12) ? 0 : 1)"
if errorlevel 1 goto :node_required

set "XL_ELECTRON_DIR="
if defined XINGLIAN_ELECTRON_DIST for %%I in ("%XINGLIAN_ELECTRON_DIST%") do set "XL_ELECTRON_DIR=%%~fI"

pushd "%~dp0"
if errorlevel 1 exit /b 1
if not defined XL_ELECTRON_DIR set "XL_ELECTRON_DIR=%CD%\.electron-dist"

call npm.cmd ls --include=dev --depth=0 >nul 2>&1
if errorlevel 1 (
  echo Installing build dependencies...
  call npm.cmd ci --include=dev --no-audit --no-fund
  if errorlevel 1 goto :failed
)

if /I "%~1"=="--electron" goto :legacy
call npm.cmd run dist:native
set "XL_EXIT=%ERRORLEVEL%"
popd
exit /b %XL_EXIT%

:legacy
set "XL_ELECTRON_VERSION="
for /f "delims=" %%V in ('node -p "require('./node_modules/electron/package.json').version"') do set "XL_ELECTRON_VERSION=%%V"
if not defined XL_ELECTRON_VERSION goto :failed

set "XL_ELECTRON_ARG="
if not exist "%XL_ELECTRON_DIR%\electron-v%XL_ELECTRON_VERSION%-win32-x64.zip" goto :no_cache
if not exist "%XL_ELECTRON_DIR%\electron-v%XL_ELECTRON_VERSION%-win32-arm64.zip" goto :no_cache
echo Using local Electron %XL_ELECTRON_VERSION% Windows runtime archives.
set XL_ELECTRON_ARG="--config.electronDist=%XL_ELECTRON_DIR%"
goto :build

:no_cache
if defined XINGLIAN_ELECTRON_DIST (
  >&2 echo XINGLIAN_ELECTRON_DIST must contain the Windows x64 and ARM64 ZIPs for Electron %XL_ELECTRON_VERSION%.
  goto :failed
)
echo Using the default Electron cache. Missing runtimes will be downloaded.

:build
echo Building the Windows installer for x64 and ARM64...
call npm.cmd run dist:electron:win -- --publish never %XL_ELECTRON_ARG%
set "XL_EXIT=%ERRORLEVEL%"
if "%XL_EXIT%"=="0" echo Build complete. Output: "%CD%\release"
popd
exit /b %XL_EXIT%

:failed
popd
exit /b 1

:node_required
>&2 echo Install Node.js 22.12 or later with npm and add it to PATH.
exit /b 1
