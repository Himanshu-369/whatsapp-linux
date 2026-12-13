#!/bin/bash
# Install WhatsApp Linux for the current user (no root needed).
#
#   ./install.sh                      # from a source checkout, after `npm run build`
#   ./install.sh path/to/app-folder   # from the extracted release tarball
#
# Installs the unpacked app instead of running the AppImage: an AppImage mounts and decompresses
# itself on every launch (~3 s before the app even starts); the unpacked app starts in ~0.5 s.
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
SRC="${1:-$HERE/dist/linux-unpacked}"
[ -d "$SRC" ] || { echo "No app folder at $SRC (build with: npm ci && npm run build)" >&2; exit 1; }
SRC="$(cd "$SRC" && pwd)"
DEST="$HOME/.local/share/whatsapp-linux"
BIN="$HOME/.local/bin/whatsapp-linux"
DESKTOP="$HOME/.local/share/applications/whatsapp-linux.desktop"
ICON_DIR="$HOME/.local/share/icons/hicolor/512x512/apps"
AUTOSTART="$HOME/.config/autostart/whatsapp-linux.desktop"

[ -x "$SRC/whatsapp" ] || { echo "No app found in $SRC (build with: npm ci && npm run build)" >&2; exit 1; }

# Replace atomically so a running copy is never half-overwritten
mkdir -p "$(dirname "$DEST")"
rm -rf "$DEST.new"
cp -a "$SRC" "$DEST.new"
rm -rf "$DEST.old"
[ -d "$DEST" ] && mv "$DEST" "$DEST.old"
mv "$DEST.new" "$DEST"
rm -rf "$DEST.old"

mkdir -p "$(dirname "$BIN")" "$ICON_DIR" "$(dirname "$DESKTOP")"
cp "$DEST/resources/icon.png" "$ICON_DIR/whatsapp-linux.png"

cat > "$BIN" <<EOF
#!/bin/bash
exec "$DEST/whatsapp" --no-sandbox "\$@"
EOF
chmod +x "$BIN"

cat > "$DESKTOP" <<EOF
[Desktop Entry]
Name=WhatsApp Linux
GenericName=Messenger
Comment=Unofficial WhatsApp Web desktop client
Exec="$DEST/whatsapp" --no-sandbox %U
Icon=whatsapp-linux
Type=Application
StartupNotify=true
StartupWMClass=whatsapp-linux
Categories=Network;Chat;InstantMessaging;
MimeType=x-scheme-handler/whatsapp;
Keywords=whatsapp;chat;messenger;im;
Terminal=false
Actions=Preferences;Quit;

[Desktop Action Preferences]
Name=Preferences
Exec="$DEST/whatsapp" --no-sandbox --preferences

[Desktop Action Quit]
Name=Quit
Exec=pkill -f "$DEST/whatsapp"
EOF
# Keep login autostart (if enabled in Preferences) pointing at this install
if [ -f "$AUTOSTART" ]; then
  sed -i "s#^Exec=.*#Exec=\"$DEST/whatsapp\" --no-sandbox --hidden#" "$AUTOSTART"
fi
update-desktop-database "$(dirname "$DESKTOP")" 2>/dev/null || true
gtk-update-icon-cache -q "$HOME/.local/share/icons/hicolor" 2>/dev/null || true

echo "Installed to $DEST"
echo "Launch it from your app menu (WhatsApp Linux) or run: whatsapp-linux"
