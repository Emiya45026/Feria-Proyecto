#!/usr/bin/env bash
# CEJJAS Monitor — Script de compilación multiplataforma
# Autor: Cesar Valenzuela
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DIST_DIR="$ROOT_DIR/dist"
APP_BUNDLE="$DIST_DIR/CEJJAS Monitor.app"

echo "==> 1/5 Building React frontend (application/dist)..."
cd "$ROOT_DIR/application"
npm run build

echo "==> 2/5 Syncing UI bundle into dist/pb_public..."
rm -rf "$DIST_DIR/pb_public"
mkdir -p "$DIST_DIR/pb_public"
cp -R "$ROOT_DIR/application/dist/." "$DIST_DIR/pb_public/"

echo "==> 3/5 Compiling native Go backend, probe engine, and launcher (darwin/arm64)..."
cd "$ROOT_DIR/server/core_backend-server"
go build -o "$DIST_DIR/cejjas-backend" ./cmd/cejjas

cd "$ROOT_DIR/server/service-operation"
go build -o "$DIST_DIR/cejjas-engine" .

cd "$ROOT_DIR/launcher"
go build -o "$DIST_DIR/cejjas-monitor" .

echo "==> 4/5 Assembling double-clickable macOS CEJJAS Monitor.app..."
rm -rf "$APP_BUNDLE"
mkdir -p "$APP_BUNDLE/Contents/MacOS" "$APP_BUNDLE/Contents/Resources/pb_public"
cp "$DIST_DIR/cejjas-monitor" "$APP_BUNDLE/Contents/MacOS/CEJJAS Monitor"
cp "$DIST_DIR/cejjas-backend" "$APP_BUNDLE/Contents/MacOS/cejjas-backend"
cp "$DIST_DIR/cejjas-engine" "$APP_BUNDLE/Contents/MacOS/cejjas-engine"
cp -R "$DIST_DIR/pb_public/." "$APP_BUNDLE/Contents/Resources/pb_public/"
chmod +x "$APP_BUNDLE/Contents/MacOS/CEJJAS Monitor" "$APP_BUNDLE/Contents/MacOS/cejjas-backend" "$APP_BUNDLE/Contents/MacOS/cejjas-engine"

cat > "$APP_BUNDLE/Contents/Info.plist" << 'EOF'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleExecutable</key>
  <string>CEJJAS Monitor</string>
  <key>CFBundleIdentifier</key>
  <string>com.cejjas.monitor</string>
  <key>CFBundleName</key>
  <string>CEJJAS Monitor</string>
  <key>CFBundleDisplayName</key>
  <string>CEJJAS Monitor</string>
  <key>CFBundleVersion</key>
  <string>1.0.0</string>
  <key>CFBundleShortVersionString</key>
  <string>1.0.0</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>LSUIElement</key>
  <true/>
</dict>
</plist>
EOF

echo "==> 5/6 Cross-compiling Windows x64 portable package (dist/windows-amd64)..."
WIN_DIR="$DIST_DIR/windows-amd64"
rm -rf "$WIN_DIR"
mkdir -p "$WIN_DIR/pb_public"
cp -R "$DIST_DIR/pb_public/." "$WIN_DIR/pb_public/"

cd "$ROOT_DIR/server/core_backend-server"
GOTOOLCHAIN=auto CGO_ENABLED=0 GOOS=windows GOARCH=amd64 go build -trimpath -ldflags="-s -w" -o "$WIN_DIR/cejjas-backend.exe" ./cmd/cejjas

cd "$ROOT_DIR/server/service-operation"
GOTOOLCHAIN=auto CGO_ENABLED=0 GOOS=windows GOARCH=amd64 go build -trimpath -ldflags="-s -w" -o "$WIN_DIR/cejjas-engine.exe" .

cd "$ROOT_DIR/launcher"
GOTOOLCHAIN=auto CGO_ENABLED=0 GOOS=windows GOARCH=amd64 go build -trimpath -ldflags="-s -w" -o "$WIN_DIR/cejjas-monitor.exe" .

echo "==> 6/6 Cross-compiling Linux portable packages (dist/linux-amd64 & dist/linux-arm64)..."
for ARCH in amd64 arm64; do
  LIN_DIR="$DIST_DIR/linux-$ARCH"
  rm -rf "$LIN_DIR"
  mkdir -p "$LIN_DIR/pb_public"
  cp -R "$DIST_DIR/pb_public/." "$LIN_DIR/pb_public/"

  cd "$ROOT_DIR/server/core_backend-server"
  GOTOOLCHAIN=auto CGO_ENABLED=0 GOOS=linux GOARCH="$ARCH" go build -trimpath -ldflags="-s -w" -o "$LIN_DIR/cejjas-backend" ./cmd/cejjas

  cd "$ROOT_DIR/server/service-operation"
  GOTOOLCHAIN=auto CGO_ENABLED=0 GOOS=linux GOARCH="$ARCH" go build -trimpath -ldflags="-s -w" -o "$LIN_DIR/cejjas-engine" .

  cd "$ROOT_DIR/launcher"
  GOTOOLCHAIN=auto CGO_ENABLED=0 GOOS=linux GOARCH="$ARCH" go build -trimpath -ldflags="-s -w" -o "$LIN_DIR/cejjas-monitor" .
  chmod +x "$LIN_DIR/cejjas-monitor" "$LIN_DIR/cejjas-backend" "$LIN_DIR/cejjas-engine"
done

echo ""
echo "Build complete!"
echo "  - macOS CLI launcher : $DIST_DIR/cejjas-monitor"
echo "  - macOS App Bundle   : $APP_BUNDLE"
echo "  - Windows x64 Folder : $WIN_DIR/cejjas-monitor.exe"
echo "  - Linux x64 Folder   : $DIST_DIR/linux-amd64/cejjas-monitor"
echo "  - Linux ARM64 Folder : $DIST_DIR/linux-arm64/cejjas-monitor"
