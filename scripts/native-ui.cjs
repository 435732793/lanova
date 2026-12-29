const fs = require('node:fs');
fs.mkdirSync('native-ui', { recursive: true });
for (const file of ['index.html', 'app.js', 'style.css', 'contacts.js']) {
  const content = fs.readFileSync('src/ui/' + file, 'utf8')
    .replace("connect-src 'none'", 'connect-src ipc: http://ipc.localhost')
    .replace('<script defer src="about.js">', '<script defer src="contacts.js"></script>\n  <script defer src="bridge.js"></script>\n  <script defer src="about.js">');
  fs.writeFileSync('native-ui/' + file, content);
}
fs.copyFileSync('src-tauri/bridge.js', 'native-ui/bridge.js');
for (const file of ['message-chime.wav', 'orbit.webp', 'nebula.webp', 'launch.css', 'launch.js', 'about.js',
  'mark.svg', 'favicon.svg', 'figtree.woff2', 'font.css', 'OFL.txt']) {
  fs.copyFileSync('src/ui/' + file, 'native-ui/' + file);
}
fs.copyFileSync('assets/icon.png', 'native-ui/icon.png');
