# Build Scripts

Scripts for building platform-specific installers.

## Prerequisites

### All Platforms
- [Node.js](https://nodejs.org/) v18+
- [Rust](https://www.rust-lang.org/tools/install)

### Windows
- Visual Studio Build Tools 2019+ with "Desktop development with C++"
- WebView2 (included in Windows 11, install on Windows 10)

### Linux (Ubuntu/Debian)
```bash
sudo apt update
sudo apt install -y \
  libwebkit2gtk-4.1-dev \
  libappindicator3-dev \
  librsvg2-dev \
  patchelf
```

### macOS
- Xcode Command Line Tools: `xcode-select --install`

## Usage

### Windows

PowerShell:
```powershell
.\scripts\build-windows.ps1
```

Command Prompt:
```cmd
scripts\build-windows.bat
```

**Output:**
- `src-tauri/target/release/bundle/msi/*.msi` - MSI Installer
- `src-tauri/target/release/bundle/nsis/*.exe` - NSIS Installer

### Linux

```bash
chmod +x scripts/build-linux.sh
./scripts/build-linux.sh
```

**Output:**
- `src-tauri/target/release/bundle/appimage/*.AppImage` - Portable
- `src-tauri/target/release/bundle/deb/*.deb` - Debian/Ubuntu

### macOS

```bash
chmod +x scripts/build-macos.sh
./scripts/build-macos.sh
# or
npm run build:mac
```

**Output:**
- `src-tauri/target/release/bundle/dmg/*.dmg` - Disk Image
- `src-tauri/target/release/bundle/macos/*.app` - App Bundle

For universal binary (Intel + Apple Silicon):
```bash
./scripts/build-macos.sh --universal
# or
npm run tauri build -- --target universal-apple-darwin
```

## GitHub Actions

The `.github/workflows/build.yml` workflow automatically builds for all platforms when a tag is pushed:

```bash
git tag v0.1.0
git push origin v0.1.0
```

This creates a draft release with all installers attached.

## Output Summary

| Platform | Format | Extension |
|----------|--------|-----------|
| Windows  | MSI    | `.msi`    |
| Windows  | NSIS   | `.exe`    |
| Linux    | AppImage | `.AppImage` |
| Linux    | Debian | `.deb`    |
| macOS    | DMG    | `.dmg`    |
| macOS    | App    | `.app`    |
