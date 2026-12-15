#!/usr/bin/env bash
set -euo pipefail

usage() {
  printf 'bash release.sh [--dry-run] [all|mac|win]\n'
}

dry_run=false
case "${1:-}" in
  --help|-h) usage; exit 0 ;;
  --dry-run) dry_run=true; shift ;;
esac

if (( $# > 1 )); then
  usage >&2
  exit 2
fi

platform="${1:-all}"
case "$platform" in
  all|mac|win) ;;
  *) usage >&2; exit 2 ;;
esac

cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
if ! command -v node >/dev/null; then
  printf '请先安装 Node.js。\n' >&2
  exit 1
fi

version="$(node -p 'require("./package.json").version')"
tag="v$version"
repo='435732793/lanova'
assets=()

shopt -s nullglob
if [[ "$platform" != win ]]; then
  mac_packages=(release/native/Xinglian-"$version"-mac-*.dmg)
  if (( ! ${#mac_packages[@]} )); then echo "缺少当前版本 Mac 轻量包" >&2; exit 1; fi
  assets+=("${mac_packages[@]}")
fi
if [[ "$platform" != mac ]]; then
  win_packages=(release/native/Xinglian-"$version"-windows-*.exe)
  if (( ! ${#win_packages[@]} )); then echo "缺少当前版本 Windows 轻量包" >&2; exit 1; fi
  assets+=("${win_packages[@]}")
fi

for asset in "${assets[@]}"; do
  if [[ ! -f "$asset" || ! -s "$asset" ]]; then
    printf '安装包 %s 缺失或为空。请先构建当前版本。\n' "$asset" >&2
    exit 1
  fi
done

printf 'GitHub Release 草稿 %s %s\n' "$repo" "$tag"
printf '  %s\n' "${assets[@]}"
if [[ "$dry_run" == true ]]; then
  exit 0
fi

if ! command -v gh >/dev/null; then
  printf '请先安装 GitHub CLI 并运行 gh auth login。\n' >&2
  exit 1
fi

gh release create "$tag" "${assets[@]}" --repo "$repo" \
  --verify-tag --draft --generate-notes --title "星联 $tag"
