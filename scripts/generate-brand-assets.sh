#!/usr/bin/env bash
set -euo pipefail

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
brand_tmp=$(mktemp -d "${TMPDIR:-/tmp}/xinglian-brand.XXXXXX")
trap 'rm -rf -- "$brand_tmp"' EXIT

# A pair of speech bubbles with a four-point star cut through the front one.
front="path 'M 436,212 C 584,212 701,316 701,451 C 701,586 584,690 436,690 Q 389,690 348,676 L 224,719 Q 199,728 207,701 L 239,610 Q 171,542 171,451 C 171,316 288,212 436,212 Z'"
back="path 'M 739,380 C 806,425 853,493 853,575 Q 853,660 792,723 L 819,803 Q 826,826 803,819 L 692,780 C 565,819 451,769 403,731 C 618,750 788,579 739,380 Z'"
star="path 'M 456,301 Q 464,286 470,303 C 480,390 500,414 580,435 Q 597,441 580,449 C 488,466 465,493 423,587 Q 415,604 409,587 C 401,503 379,474 298,454 Q 280,447 298,440 C 384,423 418,392 456,301 Z'"
tile='roundrectangle 75,75 949,949 207,207'

draw_mark() {
  magick -size 1024x1024 xc:none -fill "$1" -draw "$back" -fill "$2" -draw "$front" \
    \( -size 1024x1024 xc:none -fill white -draw "$star" \) -compose DstOut -composite "$3"
}

draw_mark '#38c89b' '#057963' "$brand_tmp/mark.png"
magick "$brand_tmp/mark.png" -trim +repage -resize 460x460 -gravity center -background none -extent 512x512 -strip PNG32:assets/logo.png

draw_mark '#a4ffda' white "$brand_tmp/light.png"
magick -size 1024x1024 gradient:'#13ca94-#006559' -alpha set \
  \( -size 1024x1024 xc:none -fill white -draw "$tile" \) -compose DstIn -composite \
  "$brand_tmp/light.png" -compose Over -composite -strip PNG32:assets/icon.png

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
