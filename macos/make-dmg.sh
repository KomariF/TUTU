#!/bin/bash
# Run with bash from a clean checkout on a Mac. Only sign artifacts built here.
set -euo pipefail
cd "$(dirname "$0")/.."
case "$(uname -m)" in
  arm64) host=arm64 ;;
  x86_64) host=x64 ;;
  *) echo "Unsupported CPU" >&2; exit 1 ;;
esac
arch="${1:-$host}"
case "$arch" in arm64|x64) ;; *) echo "Expected arm64 or x64"; exit 1 ;; esac
if [[ "$host" != "$arch" ]]; then
  echo "Native tests require $arch, found $host" >&2
  exit 1
fi
python3 macos/package.py "$arch"
base="TuTu-1.8.1-macOS-preview-$arch"
work="$(mktemp -d "$PWD/dist/mac-dmg.XXXXXX")"
ditto -x -k "dist/$base.zip" "$work"
bundle="$work/TuTu.app"
# Ad hoc integrity signature for testing. This is not Developer ID or notarization.
codesign --force --deep --sign - "$bundle"
codesign --verify --strict --deep "$bundle"
node macos/test.cjs "$bundle/Contents/MacOS/Electron"
ln -s /Applications "$work/Applications"
hdiutil create -ov -volname TuTu -srcfolder "$work" -format UDZO "dist/$base.dmg"
hdiutil verify "dist/$base.dmg"
(cd dist && shasum -a 256 "$base.dmg" | tee "$base.dmg.sha256")
