#!/bin/bash
set -euo pipefail

cd "$(dirname "$0")/.."

CONFIG="${CONFIG:-release}"
IDENTITY="${CODESIGN_IDENTITY:--}"
VERSION="${VERSION:-$(sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' ../../package.json | head -1)}"
BUILD_NUMBER="${BUILD_NUMBER:-$(git rev-list --count HEAD 2>/dev/null || echo 1)}"
APP_NAME="${APP_NAME:-Revoada}"
BUNDLE_ID="${BUNDLE_ID:-com.example.revoada.mac}"
DESKTOP="../desktop"
APP="build/$APP_NAME.app"
UI_SOUNDS=(mic-on mic-off hear-on hear-off poke mentioned)

BUILD_FLAGS=(-c "$CONFIG")
if [ "${UNIVERSAL:-0}" = "1" ]; then BUILD_FLAGS+=(--arch arm64 --arch x86_64); fi

swift build "${BUILD_FLAGS[@]}"
BIN="$(swift build "${BUILD_FLAGS[@]}" --show-bin-path)"

rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Frameworks" "$APP/Contents/Resources/ui-sounds"

cp "$BIN/Parrot" "$APP/Contents/MacOS/Parrot"
for framework in LiveKitWebRTC RustLiveKitFFI; do
  ditto "$BIN/$framework.framework" "$APP/Contents/Frameworks/$framework.framework"
done
install_name_tool -add_rpath @executable_path/../Frameworks "$APP/Contents/MacOS/Parrot"

cp Resources/Info.plist "$APP/Contents/Info.plist"
plutil -replace CFBundleShortVersionString -string "$VERSION" "$APP/Contents/Info.plist"
plutil -replace CFBundleVersion -string "$BUILD_NUMBER" "$APP/Contents/Info.plist"
plutil -replace CFBundleIdentifier -string "$BUNDLE_ID" "$APP/Contents/Info.plist"
plutil -replace CFBundleName -string "$APP_NAME" "$APP/Contents/Info.plist"
plutil -replace CFBundleDisplayName -string "$APP_NAME" "$APP/Contents/Info.plist"
plutil -replace RevoadaServerURL -string "${REVOADA_SERVER_URL:-http://localhost:4000}" "$APP/Contents/Info.plist"

ICONSET="$(mktemp -d)/AppIcon.iconset"
mkdir -p "$ICONSET"
for size in 16 32 128 256 512; do
  sips -z "$size" "$size" "$DESKTOP/build/icon-mac.png" --out "$ICONSET/icon_${size}x${size}.png" > /dev/null
  sips -z "$((size * 2))" "$((size * 2))" "$DESKTOP/build/icon-mac.png" --out "$ICONSET/icon_${size}x${size}@2x.png" > /dev/null
done
iconutil -c icns "$ICONSET" -o "$APP/Contents/Resources/AppIcon.icns"

for sound in "${UI_SOUNDS[@]}"; do
  cp "$DESKTOP/src/renderer/public/ui-sounds/$sound.mp3" "$APP/Contents/Resources/ui-sounds/$sound.mp3"
done
cp "$DESKTOP"/src/renderer/public/ui-sounds/{enter,leave}-*.mp3 "$APP/Contents/Resources/ui-sounds/"
ditto Resources/Fonts "$APP/Contents/Resources/Fonts"
cp "$DESKTOP/src/renderer/icon.png" "$APP/Contents/Resources/logo.png"

SIGN_FLAGS=(--force --sign "$IDENTITY")
if [ "$IDENTITY" != "-" ]; then SIGN_FLAGS+=(--options runtime --timestamp); fi
for framework in "$APP"/Contents/Frameworks/*.framework; do
  codesign "${SIGN_FLAGS[@]}" "$framework"
done
codesign "${SIGN_FLAGS[@]}" --entitlements Resources/Parrot.entitlements "$APP"
codesign --verify --strict "$APP"

echo "$APP ($VERSION, build $BUILD_NUMBER, $CONFIG)"
