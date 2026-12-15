const fs = require('node:fs');
fs.mkdirSync('native-ui', { recursive: true });
for (const file of ['index.html', 'app.js', 'style.css', 'contacts.js']) {
  const content = fs.readFileSync('src/ui/' + file, 'utf8')
    .replaceAll('../../assets/icon.png', 'icon.png')
    .replace("connect-src 'none'", 'connect-src ipc: http://ipc.localhost')
    .replace('<script defer src="app.js">', '<script defer src="contacts.js"></script>\n  <script defer src="bridge.js"></script>\n  <script defer src="app.js">');
  fs.writeFileSync('native-ui/' + file, content);
}
fs.copyFileSync('src-tauri/bridge.js', 'native-ui/bridge.js');
fs.copyFileSync('src/ui/message-chime.wav', 'native-ui/message-chime.wav');
fs.copyFileSync('assets/icon.png', 'native-ui/icon.png');
