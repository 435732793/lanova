#!/usr/bin/env bash
set -euo pipefail

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
brand_tmp=$(mktemp -d "${TMPDIR:-/tmp}/xinglian-brand.XXXXXX")
trap 'rm -rf -- "$brand_tmp"' EXIT

star="path 'M 512,235 C 520,235 524,241 526,249 C 565,415 611,459 761,498 C 777,502 777,522 761,526 C 611,565 565,609 526,775 C 522,794 502,794 498,775 C 459,609 413,565 263,526 C 247,522 247,502 263,498 C 413,459 459,415 498,249 C 500,241 504,235 512,235 Z'"
orbit='push graphic-context translate 512,512 rotate -34 ellipse 0,0 312,151 0,360 pop graphic-context'
nodes='circle 771,338 793,338 circle 253,686 273,686'
tile='roundrectangle 75,75 949,949 207,207'

magick -size 1024x1024 xc:none -fill white -draw "$star" "$brand_tmp/star.png"
magick -size 1024x1024 xc:none -fill none -stroke '#36a781' -strokewidth 22 -draw "$orbit" \
  -stroke none -fill '#087758' -draw "$star" -fill '#147f62' -draw "$nodes" \
  -resize 512x512 -strip PNG32:assets/logo.png

magick -size 1024x1024 radial-gradient:'#216e58-#0b2923' -gravity center -alpha set \
  \( -size 1024x1024 xc:none -fill white -draw "$tile" \) -compose DstIn -composite -compose Over \
  -fill none -stroke '#398976' -strokewidth 3 -draw 'roundrectangle 77,77 947,947 207,207' \
  -stroke '#57c6a2' -strokewidth 19 -draw "$orbit" \
  -stroke none -fill '#97f1c7' -draw "$nodes" \
  \( -size 1024x1024 gradient:'#e7ffbf-#78edbd' -alpha set "$brand_tmp/star.png" -compose DstIn -composite \) \
  -compose Over -composite -strip PNG32:assets/icon.png

magick assets/icon.png -define icon:auto-resize=256,128,64,48,32,24,16 assets/icon.ico

# ICNS stores PNG images in size-specific chunks, including the Retina variants.
node <<'JS'
const { execFileSync } = require('node:child_process');
const { writeFileSync } = require('node:fs');
const sizes = { icp4: 16, icp5: 32, icp6: 64, ic07: 128, ic08: 256, ic09: 512, ic10: 1024, ic11: 32, ic12: 64, ic13: 256, ic14: 512 };
const images = new Map();

function header(type, size) {
  const bytes = Buffer.alloc(8);
  bytes.write(type);
  bytes.writeUInt32BE(size + 8, 4);
  return bytes;
}

const chunks = Object.entries(sizes).flatMap(([type, size]) => {
  if (!images.has(size)) {
    const png = execFileSync('magick', ['assets/icon.png', '-resize', `${size}x${size}`, '-strip', 'PNG32:-']);
    images.set(size, png);
  }
  const png = images.get(size);
  return [header(type, png.length), png];
});
const contents = Buffer.concat(chunks);
writeFileSync('assets/icon.icns', Buffer.concat([header('icns', contents.length), contents]));
JS

# The empty tiles align with the app and Applications icons placed by the DMG config.
magick -size 1080x720 gradient:'#f9fffc-#e9f6ef' \
  -fill none -stroke '#d9ece2' -strokewidth 2 \
  -draw 'ellipse 42,72 236,163 0,360 ellipse 1056,665 243,149 0,360' \
  -fill '#f7fcfa' -stroke '#cce5d7' -strokewidth 2 \
  -draw 'roundrectangle 150,302 390,566 44,44 roundrectangle 690,302 930,566 44,44' \
  -stroke '#4b9d83' -strokewidth 5 -fill none \
  -draw 'stroke-linecap round stroke-linejoin round path "M 507,434 H 572 M 550,412 L 572,434 L 550,456"' \
  \( assets/logo.png -trim +repage -resize 82x82 \) -gravity northwest -geometry +413+96 -compose Over -composite \
  -font Hiragino-Sans-GB-W6 -pointsize 64 -fill '#12382d' -stroke none -gravity northwest -annotate +523+85 '星联' \
  -font Avenir-Next-Medium -pointsize 25 -fill '#476c61' -gravity north -annotate +0+199 'Connect Locally. Share Freely.' \
  -font Hiragino-Sans-GB-W3 -pointsize 27 -fill '#2d5d4d' -gravity south -annotate +0+64 '将星联拖入「应用程序」' \
  -strip PNG24:assets/dmg-background@2x.png
magick assets/dmg-background@2x.png -resize 540x360 -strip PNG24:assets/dmg-background.png

# NSIS Modern UI expects uncompressed 24-bit BMP assets at these exact sizes.
magick -size 164x314 gradient:'#163f36-#0b2620' -fill none -stroke '#2d5c4e' -strokewidth 1 \
  -draw 'ellipse 143,296 110,60 0,360 ellipse 143,296 92,48 0,360' \
  -stroke none -fill '#65b69d' -draw 'circle 85,245 88,245' \
  \( assets/icon.png -resize 94x94 \) -gravity north -geometry +0+35 -compose Over -composite \
  -font Hiragino-Sans-GB-W6 -fill '#e5fcf3' -pointsize 30 -gravity north -annotate +0+143 '星联' \
  -font Avenir-Next-Medium -fill '#bbdace' -pointsize 12 -gravity north \
  -annotate +0+194 'Connect Locally.' -annotate +0+212 'Share Freely.' \
  -alpha off -type TrueColor -compress none BMP3:assets/windows-installer-sidebar.bmp

magick -size 150x57 xc:white \
  \( assets/icon.png -resize 46x46 \) -gravity northeast -geometry +8+5 -compose Over -composite \
  -font Hiragino-Sans-GB-W6 -fill '#143b2f' -pointsize 22 -gravity northwest -annotate +45+15 '星联' \
  -alpha off -type TrueColor -compress none BMP3:assets/windows-installer-header.bmp
