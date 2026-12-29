#!/usr/bin/env bash
set -euo pipefail

usage() {
  printf 'bash release.sh [--dry-run|--internal] [all|mac|win]\n'
}

dry_run=false
internal=false
case "${1:-}" in
  --help|-h) usage; exit 0 ;;
  --dry-run) dry_run=true; shift ;;
  --internal) internal=true; shift ;;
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
dir="${XINGLIAN_OUTPUT:-release/native}"

shopt -s nullglob
if [[ "$platform" != win ]]; then
  mac_packages=("$dir"/Xinglian-"$version"-mac-*.dmg)
  if (( ! ${#mac_packages[@]} )); then echo "缺少当前版本 Mac 轻量包" >&2; exit 1; fi
  assets+=("${mac_packages[@]}")
fi
if [[ "$platform" != mac ]]; then
  win_packages=("$dir"/Xinglian-"$version"-windows-*.exe)
  if (( ! ${#win_packages[@]} )); then echo "缺少当前版本 Windows 轻量包" >&2; exit 1; fi
  assets+=("${win_packages[@]}")
fi

for asset in "${assets[@]}"; do
  if [[ ! -f "$asset" || ! -s "$asset" ]]; then
    printf '安装包 %s 缺失或为空。请先构建当前版本。\n' "$asset" >&2
    exit 1
  fi
done

node scripts/publish.cjs "$dir" "${assets[@]}"
assets+=("$dir/SHA256SUMS.txt")
printf 'GitHub Release 内测草稿 %s %s\n' "$repo" "$tag"
printf '  %s\n' "${assets[@]}"
if [[ "$dry_run" == true ]]; then
  exit 0
fi

if [[ "$internal" != true ]]; then
  echo "正式发布已阻止。尚未配置 Developer ID、公证及 Authenticode 发布者验签。仅创建内测草稿请使用 --internal。" >&2
  exit 1
fi

if ! command -v gh >/dev/null; then
  printf '请先安装 GitHub CLI 并运行 gh auth login。\n' >&2
  exit 1
fi

gh release create "$tag" "${assets[@]}" --repo "$repo" \
  --verify-tag --draft --prerelease --generate-notes --title "星联 $tag（内测，未核验发行签名）"
