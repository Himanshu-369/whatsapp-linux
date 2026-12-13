<p align="center">
  <img src="assets/icons/icon-256x256.png" width="112" alt="WhatsApp Linux icon">
</p>

<h1 align="center">WhatsApp Linux</h1>

<p align="center">
  A fast, polished, <b>unofficial</b> WhatsApp desktop client for Linux, with voice and video calls, a native-feeling window and a tray that never misses a message.
</p>

<p align="center">
  <a href="https://github.com/Himanshu-369/whatsapp-linux/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/Himanshu-369/whatsapp-linux?color=2fd67f"></a>
  <img alt="Platform" src="https://img.shields.io/badge/platform-Linux%20x64-informational">
  <img alt="Electron" src="https://img.shields.io/badge/Electron-45-47848f">
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-blue"></a>
</p>

<p align="center">
  <img src="docs/screenshots/chat.png" alt="WhatsApp Linux with the Midnight theme showing a group chat" width="900">
</p>

> [!IMPORTANT]
> This is an independent open-source project. It is **not affiliated with, endorsed by or supported by WhatsApp or Meta**. It loads the official [WhatsApp Web](https://web.whatsapp.com) in a dedicated window and adds desktop integration on top. "WhatsApp" is a trademark of its owner, used here only to say what the app connects to.
>
> Screenshots in this README are **mockups with invented contacts and messages**, built from [`docs/mockups`](docs/mockups).

## Why

There is no official WhatsApp app for Linux, and the usual answer is a browser tab or a heavy wrapper. WhatsApp Linux aims to feel like a real desktop app: it opens fast, sits in your tray, shows native notifications, places calls, and looks good doing it.

## Features

**Desktop integration**
- System tray with unread badge, close-to-tray, and a quick **Mute notifications** toggle
- Native notifications; clicking one brings the window back
- **Start at login** (hidden in the tray), so chats are already loaded when you open it
- Launcher entry with a **Preferences** right-click action, plus `whatsapp-linux` on your `PATH`
- Links open in your default browser; WhatsApp pages stay in the app

**Calls and media**
- Voice and video calls, microphone, camera and headset support
- Screen sharing through PipeWire on Wayland

**Look and feel** (Personal theme, on by default)
- **Midnight** (dark) and **Daylight** (light) palettes that follow WhatsApp's own theme setting
- Frameless window with **rounded corners** and a GNOME-style header bar; square when maximized
- Bundled **Inter** font, rounder tail-less bubbles, floating composer, soft accent glow
- Home screen **clock and greeting** instead of an empty pane
- Optional **Mac-style icons**: a thin, rounded icon set (original drawings), switched on live
- **Interface scale** from 50% to 200%, remembered between launches

**Performance**
- Window on screen in about **0.6 s**, with a splash while WhatsApp loads
- Boot recovery: failed loads retry automatically, and a stuck loading screen reloads once
- Web cache capped at 100 MB and stale compiled code cleared weekly, so disk use stays around 250 MB instead of growing past 1 GB
- Optional **Low memory mode** (about 15% less RAM)

## Screenshots

| Home | Light theme |
|---|---|
| <img src="docs/screenshots/home.png" alt="Home screen with clock and greeting"> | <img src="docs/screenshots/light.png" alt="Daylight theme with a group chat"> |
| **Mac-style icons** | **Photo viewer** |
| <img src="docs/screenshots/mac.png" alt="Mac-style icon set enabled"> | <img src="docs/screenshots/viewer.png" alt="Photo viewer with its toolbar below the header bar"> |

<p align="center">
  <img src="docs/screenshots/preferences.png" alt="Preferences window" width="560">
</p>

## Install

Requirements: a 64-bit Linux desktop (tested on Ubuntu with GNOME on Wayland).

### Option 1: AppImage (one file)

1. Download `WhatsApp-Linux-<version>-x86_64.AppImage` from the [latest release](https://github.com/Himanshu-369/whatsapp-linux/releases/latest).
2. Run it:
   ```bash
   chmod +x WhatsApp-Linux-*-x86_64.AppImage
   ./WhatsApp-Linux-*-x86_64.AppImage --no-sandbox
   ```

### Option 2: Install to your user (faster startup, recommended)

An AppImage unpacks itself on every launch, which costs about 3 seconds. Installing the unpacked app avoids that.

1. Download `WhatsApp-Linux-<version>-x64.tar.gz` and `install.sh` from the [latest release](https://github.com/Himanshu-369/whatsapp-linux/releases/latest).
2. Install:
   ```bash
   tar xzf WhatsApp-Linux-*-x64.tar.gz
   bash install.sh WhatsApp-Linux-*-x64
   ```

This installs to `~/.local/share/whatsapp-linux`, adds **WhatsApp Linux** to your app menu, and puts `whatsapp-linux` in `~/.local/bin`. No root needed. Run the same steps again to update.

### Option 3: Build from source

```bash
git clone https://github.com/Himanshu-369/whatsapp-linux.git
cd whatsapp-linux
npm ci
npm run build        # builds dist/ (AppImage, tar.gz and dist/linux-unpacked)
./install.sh         # installs dist/linux-unpacked
```

For development, `npm start` runs the app straight from the source tree.

### First launch

Scan the QR code with WhatsApp on your phone (**Settings → Linked devices → Link a device**). Your session is kept until you log out.

### Uninstall

```bash
rm -rf ~/.local/share/whatsapp-linux ~/.local/bin/whatsapp-linux \
  ~/.local/share/applications/whatsapp-linux.desktop \
  ~/.local/share/icons/hicolor/512x512/apps/whatsapp-linux.png \
  ~/.config/autostart/whatsapp-linux.desktop
rm -rf "$HOME/.config/WhatsApp Linux"   # also removes your login session and settings
```

## Using it

**Preferences**: tray menu → Preferences, <kbd>Ctrl</kbd>+<kbd>,</kbd>, the launcher's right-click menu, or `whatsapp-linux --preferences`.

| Shortcut | Action |
|---|---|
| <kbd>Ctrl</kbd>+<kbd>,</kbd> | Preferences |
| <kbd>Ctrl</kbd>+<kbd>=</kbd> / <kbd>Ctrl</kbd>+<kbd>-</kbd> / <kbd>Ctrl</kbd>+<kbd>0</kbd> | Interface scale up / down / reset |
| <kbd>Ctrl</kbd>+<kbd>W</kbd> | Hide to tray |
| <kbd>Ctrl</kbd>+<kbd>Q</kbd> | Quit |
| <kbd>Ctrl</kbd>+<kbd>R</kbd> / <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>R</kbd> | Reload / reload ignoring cache |
| <kbd>F12</kbd> | Developer tools |

| Command-line flag | Effect |
|---|---|
| `--hidden` | Start in the tray without showing the window (used by Start at login) |
| `--preferences` | Open Preferences (also works while the app is running) |
| `--no-sandbox` | Needed on distributions that restrict user namespaces (for example Ubuntu 24.04 and later) |

Settings are stored in `~/.config/WhatsApp Linux/settings.json`.

## How it works

- **Electron 45** loads `https://web.whatsapp.com` in an isolated, sandboxed session (`persist:whatsapp`). Only WhatsApp's origin can navigate in the app or get camera, microphone and notification permissions.
- The **header bar** is a separate page ([`src/titlebar.html`](src/titlebar.html)), and WhatsApp runs in its own view underneath it. WhatsApp's overlays, like the photo viewer, can therefore never end up under the header bar.
- The **theme** ([`src/theme.css`](src/theme.css)) overrides WhatsApp's design-system colour tokens. WhatsApp renames the CSS classes that declare those tokens in almost every release, so [`src/preload.js`](src/preload.js) finds them in the live stylesheets on each load instead of hard-coding them.
- **Mac-style icons** ([`src/mac-icons.js`](src/mac-icons.js)) are matched to WhatsApp's icons by name and drawn on top with CSS masks, so they can be switched on and off live.
- **Calling**: WhatsApp Web only offers calls on some platforms. The preload identifies the app to WhatsApp as Chrome on Windows and enables the web calling stack inside WhatsApp's own code. This depends on WhatsApp's internals and may break when WhatsApp updates. Please open an issue if it does.

### Project layout

```
src/
  main.js              app, window, tray, Preferences, shortcuts, boot recovery
  preload.js           runs inside WhatsApp: calling, theme tokens, icons, unread count, clock
  theme.css            Personal theme
  mac-icons.js         Mac-style icon set
  titlebar.html        header bar and boot splash
  settings.html        Preferences window
assets/                app icon, tray icons, Inter font
docs/mockups/          sources for the README screenshots and the app icon
install.sh             per-user installer
```

## Privacy

WhatsApp Linux has no servers, no analytics and no telemetry. It talks only to WhatsApp's own servers, exactly like WhatsApp Web in a browser. Messages stay end-to-end encrypted by WhatsApp. Your session and settings live in `~/.config/WhatsApp Linux`.

## Troubleshooting

- **The app doesn't start, or there is a sandbox error**: start it with `--no-sandbox` (the installer and launcher already do).
- **Stuck on the loading screen**: the app reloads by itself after 60 seconds. You can also press <kbd>Ctrl</kbd>+<kbd>R</kbd>, or use **Clear Cache & Reset** in the tray menu (you may need to scan the QR code again).
- **Calls are unavailable**: WhatsApp may have changed its internals. Please [open an issue](https://github.com/Himanshu-369/whatsapp-linux/issues) and include the output of `whatsapp-linux` run from a terminal.
- **Something looks wrong after a WhatsApp update**: switch off **Personal theme** in Preferences to get WhatsApp's own look, and please report it.

## Regenerating the icon and screenshots

The icon and the README screenshots are built from HTML/SVG in [`docs/mockups`](docs/mockups) with Electron's offscreen renderer:

```bash
npx electron docs/mockups/render.js "docs/mockups/app.html#chat" docs/screenshots/chat.png 1440 900 1 --no-sandbox
```

Variants: `home`, `chat`, `light`, `mac`, `viewer`.

## Credits

- [Electron](https://www.electronjs.org/) and [electron-builder](https://www.electron.build/)
- [Inter](https://rsms.me/inter/) by Rasmus Andersson ([SIL Open Font License](assets/fonts/LICENSE-Inter-OFL.txt))

## License

[MIT](LICENSE) for the code in this repository. The bundled Inter font is under the SIL Open Font License 1.1.
