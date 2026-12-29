#!/usr/bin/env bash
set -euo pipefail

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."

# Two halves of a star, separated by a path between devices.
sed -e 's/#ffd39b/#9f5819/' -e '/<svg /a\
  <style>@media(prefers-color-scheme:dark){svg{fill:#ffd39b}}</style>
' src/ui/mark.svg > src/ui/favicon.svg
magick -background none -density 3072 src/ui/mark.svg -resize 460x460 -gravity center \
  -extent 512x512 -strip PNG32:assets/logo.png
magick -size 1024x1024 xc:none -fill '#10171f' -stroke '#40464b' -strokewidth 5 -draw 'roundrectangle 75,75 949,949 201,201' \
  \( assets/logo.png -resize 704x704 \) \
  -gravity center -compose Over -composite -strip PNG32:assets/icon.png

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
magick -size 1080x720 gradient:'#0c1219-#101e29' \
  -fill none -stroke '#2a3037' -strokewidth 2 \
  -draw 'ellipse 42,72 236,163 0,360 ellipse 1056,665 243,149 0,360' \
  -fill '#d4dce2' -stroke '#f5e2c7' -strokewidth 2 \
  -draw 'roundrectangle 130,262 410,556 40,40 roundrectangle 670,262 950,556 44,44' \
  -stroke '#ffd39b' -strokewidth 5 -fill none \
  -draw 'stroke-linecap round stroke-linejoin round path "M 507,386 H 572 M 550,364 L 572,386 L 550,408"' \
  \( assets/logo.png -trim +repage -resize 82x82 \) -gravity northwest -geometry +413+63 -compose Over -composite \
  -font Hiragino-Sans-GB-W6 -pointsize 64 -fill '#fff4df' -stroke none -gravity northwest -annotate +523+52 '星联' \
  -font Hiragino-Sans-GB-W3 -pointsize 29 -fill '#fff4df' -gravity north -annotate +0+169 '请先退出旧版，再将星联拖入「应用程序」' \
  -strip PNG24:assets/dmg-background@2x.png
magick assets/dmg-background@2x.png -resize 540x360 -strip PNG24:assets/dmg-background.png

# NSIS Modern UI expects uncompressed 24-bit BMP assets at these exact sizes.
magick -size 164x314 gradient:'#18293a-#080e13' -fill none -stroke '#66503a' -strokewidth 1 \
  -draw 'ellipse 143,296 110,60 0,360 ellipse 143,296 92,48 0,360' \
  -stroke none -fill '#ffd39b' -draw 'circle 85,245 88,245' \
  \( assets/icon.png -resize 94x94 \) -gravity north -geometry +0+35 -compose Over -composite \
  -font Hiragino-Sans-GB-W6 -fill '#ffffff' -pointsize 30 -gravity north -annotate +0+143 '星联' \
  -font Avenir-Next-Medium -fill '#d0d1ce' -pointsize 12 -gravity north \
  -annotate +0+194 'Connect Locally.' -annotate +0+212 'Share Freely.' \
  -alpha off -type TrueColor -compress none BMP3:assets/windows-installer-sidebar.bmp

magick -size 150x57 xc:white \
  \( assets/icon.png -resize 46x46 \) -gravity northeast -geometry +8+5 -compose Over -composite \
  -font Hiragino-Sans-GB-W6 -fill '#17203b' -pointsize 22 -gravity northwest -annotate +45+15 '星联' \
  -alpha off -type TrueColor -compress none BMP3:assets/windows-installer-header.bmp
