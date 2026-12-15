#!/usr/bin/env bash
set -euo pipefail

if [[ "$(uname -s)" != Darwin ]]; then
  printf '请在 macOS 上运行此脚本，以同时生成 macOS 和 Windows 安装包。\n' >&2
  exit 1
fi

if ! command -v node >/dev/null || ! command -v npm >/dev/null; then
  printf '请先安装 Node.js 22.12 或更新版本。\n' >&2
  exit 1
fi

if [[ "${1:-}" != --electron ]]; then
  cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
  if [[ ! -x node_modules/.bin/tauri ]]; then
    npm ci --include=dev --no-audit --no-fund
  fi
  npm run dist:native
  if command -v x86_64-w64-mingw32-gcc >/dev/null && command -v makensis >/dev/null && rustup target list --installed | grep -qx x86_64-pc-windows-gnu; then
    npm run dist:native -- x86_64-pc-windows-gnu
  fi
  exit 0
fi

electron_dist_override=''
if [[ -n "${XINGLIAN_ELECTRON_DIST:-}" ]]; then
  if ! electron_dist_override="$(cd -- "$XINGLIAN_ELECTRON_DIST" && pwd -P)"; then
    printf '无法访问 XINGLIAN_ELECTRON_DIST 指定的目录。\n' >&2
    exit 1
  fi
fi

cd -- "$(dirname -- "${BASH_SOURCE[0]}")"

if ! npm ls --include=dev --depth=0 >/dev/null 2>&1; then
  printf '正在安装打包依赖…\n'
  npm ci --include=dev --no-audit --no-fund
fi

electron_dist="${electron_dist_override:-$PWD/.electron-dist}"
electron_version="$(node -p 'require("./node_modules/electron/package.json").version')"
set --
if [[ -s "$electron_dist/electron-v$electron_version-darwin-arm64.zip" &&
      -s "$electron_dist/electron-v$electron_version-darwin-x64.zip" &&
      -s "$electron_dist/electron-v$electron_version-win32-arm64.zip" &&
      -s "$electron_dist/electron-v$electron_version-win32-x64.zip" ]]; then
  printf '使用本地 Electron %s 运行时缓存。\n' "$electron_version"
  set -- "--config.electronDist=$electron_dist"
elif [[ -n "$electron_dist_override" ]]; then
  printf '指定目录缺少 Electron %s 的四个运行时 ZIP。\n' "$electron_version" >&2
  exit 1
else
  printf '使用 Electron 的默认缓存，缺少的运行时将自动下载。\n'
fi

printf '\n正在构建 macOS 安装包（Apple 芯片和 Intel）…\n'
npm run dist:electron:mac -- --publish never "$@"

printf '\n正在构建 Windows 安装包（x64 和 ARM64）…\n'
npm run dist:electron:win -- --publish never "$@"

printf '\n打包完成。安装包位于 %s/release/\n' "$PWD"
