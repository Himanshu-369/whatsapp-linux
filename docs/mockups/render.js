// Renders an HTML/SVG file to PNG with Electron's offscreen renderer (transparent background kept).
// Used to produce the app icon and the README screenshots from the mockups in this folder.
//   npx electron docs/mockups/render.js <input.html[#variant]> <output.png> <width> <height> [scale]
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const [input, output, width, height, scale = '1'] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
app.commandLine.appendSwitch('force-device-scale-factor', scale);
app.disableHardwareAcceleration();

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: Number(width),
    height: Number(height),
    show: false,
    transparent: true,
    frame: false,
    backgroundColor: '#00000000',
    webPreferences: { offscreen: true }
  });
  const [file, hash] = input.split('#'); // "app.html#chat" picks a mockup variant
  await win.loadFile(path.resolve(file), hash ? { hash } : undefined);
  await new Promise((r) => setTimeout(r, 600)); // fonts + first paint
  const image = await win.webContents.capturePage();
  fs.writeFileSync(path.resolve(output), image.toPNG());
  app.quit();
});
