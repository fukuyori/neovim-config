#!/bin/bash
# build-macos.sh
# macOS Installer Build Script for Neovim Config GUI
# Requires: Node.js, Rust, Xcode Command Line Tools

set -e

PRODUCT_NAME="Neovim Config"
APP_VERSION="$(node -p "require('./package.json').version")"

echo "========================================"
echo " ${PRODUCT_NAME} GUI - macOS Build"
echo " Version: ${APP_VERSION}"
echo "========================================"
echo ""

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
NC='\033[0m' # No Color

# Check prerequisites
echo -e "${YELLOW}[1/5] Checking prerequisites...${NC}"

# Xcode Command Line Tools
if ! xcode-select -p &> /dev/null; then
    echo -e "${RED}Error: Xcode Command Line Tools not installed${NC}"
    echo "Install with: xcode-select --install"
    exit 1
fi
echo -e "  Xcode CLI: ${GREEN}OK${NC}"

# Node.js
if ! command -v node &> /dev/null; then
    echo -e "${RED}Error: Node.js is not installed${NC}"
    echo "Install with: brew install node"
    exit 1
fi
echo -e "  Node.js: ${GREEN}$(node --version)${NC}"

# Rust
if ! command -v rustc &> /dev/null; then
    echo -e "${RED}Error: Rust is not installed${NC}"
    echo "Install with: curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh"
    exit 1
fi
echo -e "  Rust: ${GREEN}$(rustc --version)${NC}"

# Ensure Tauri icons exist for bundling
if [ ! -f "src-tauri/icons/32x32.png" ] || [ ! -f "src-tauri/icons/icon.icns" ] || [ ! -f "src-tauri/icons/icon.ico" ]; then
    echo "  Generating missing Tauri icons from src-tauri/icons/app-icon.png..."
    npx tauri icon src-tauri/icons/app-icon.png
fi
echo -e "  Tauri icons: ${GREEN}OK${NC}"

# Check architecture
ARCH=$(uname -m)
echo -e "  Architecture: ${GREEN}${ARCH}${NC}"

# Build options
BUILD_ARGS=""
BUILD_MODE="native architecture"

if [[ "${1:-}" == "--universal" ]] || [[ "${BUILD_UNIVERSAL:-}" == "1" ]]; then
    BUILD_ARGS="--target universal-apple-darwin"
    BUILD_MODE="universal"
fi

# Add Rust targets only for universal builds
echo ""
echo -e "${YELLOW}[2/5] Checking Rust targets...${NC}"

if [[ "$BUILD_MODE" == "universal" ]]; then
    if [[ "$ARCH" == "arm64" ]]; then
        if ! rustup target list --installed | grep -q "x86_64-apple-darwin"; then
            echo "  Adding x86_64-apple-darwin target for universal binary..."
            rustup target add x86_64-apple-darwin
        fi
        echo -e "  Targets: ${GREEN}arm64, x86_64 (universal)${NC}"
    else
        if ! rustup target list --installed | grep -q "aarch64-apple-darwin"; then
            echo "  Adding aarch64-apple-darwin target for universal binary..."
            rustup target add aarch64-apple-darwin
        fi
        echo -e "  Targets: ${GREEN}x86_64, arm64 (universal)${NC}"
    fi
else
    echo -e "  Targets: ${GREEN}${ARCH} only${NC}"
fi

# Install npm dependencies
echo ""
echo -e "${YELLOW}[3/5] Installing npm dependencies...${NC}"
npm install

# Build frontend
echo ""
echo -e "${YELLOW}[4/5] Building frontend...${NC}"
npm run build

# Build Tauri
echo ""
echo -e "${YELLOW}[5/5] Building Tauri application...${NC}"
echo "  This may take several minutes on first build..."

# Ask for universal binary (optional)
if [[ "$BUILD_MODE" == "universal" ]]; then
    echo "  Building universal binary..."
elif [[ ! -t 0 ]]; then
    echo "  Non-interactive shell detected, building native architecture binary..."
else
    read -p "Build universal binary (Intel + Apple Silicon)? (y/N) " -n 1 -r
    echo
    if [[ $REPLY =~ ^[Yy]$ ]]; then
        BUILD_ARGS="--target universal-apple-darwin"
        BUILD_MODE="universal"
        echo "  Building universal binary..."
    fi
fi

if ! npm run tauri build -- $BUILD_ARGS; then
    echo ""
    echo -e "${YELLOW}  Tauri DMG bundling failed, attempting headless-safe DMG fallback...${NC}"

    TARGET_ROOT="src-tauri/target/release"
    if [[ "$BUILD_MODE" == "universal" ]]; then
        TARGET_ROOT="src-tauri/target/universal-apple-darwin/release"
    fi

    APP_PATH="${TARGET_ROOT}/bundle/macos/${PRODUCT_NAME}.app"
    DMG_SCRIPT="${TARGET_ROOT}/bundle/dmg/bundle_dmg.sh"
    DMG_DIR="${TARGET_ROOT}/bundle/dmg"

    if [[ ! -d "${APP_PATH}" ]]; then
        echo -e "${RED}Error: app bundle was not created, so DMG fallback could not run.${NC}"
        exit 1
    fi

    mkdir -p "${DMG_DIR}"

    if [[ "$BUILD_MODE" == "universal" ]]; then
        DMG_ARCH="universal"
    else
        if [[ "$ARCH" == "arm64" ]]; then
            DMG_ARCH="aarch64"
        else
            DMG_ARCH="x86_64"
        fi
    fi

    DMG_PATH="${DMG_DIR}/${PRODUCT_NAME}_${APP_VERSION}_${DMG_ARCH}.dmg"

    "${DMG_SCRIPT}" \
        --volname "${PRODUCT_NAME}" \
        --window-size 540 380 \
        --icon-size 128 \
        --icon "${PRODUCT_NAME}.app" 140 170 \
        --app-drop-link 400 170 \
        --skip-jenkins \
        "${DMG_PATH}" \
        "${TARGET_ROOT}/bundle/macos"
fi

# Output
echo ""
echo -e "${GREEN}Build complete!${NC}"
echo ""
echo -e "${CYAN}========================================${NC}"
echo -e "${CYAN} Output files:${NC}"
echo -e "${CYAN}========================================${NC}"

OUTPUT_DIR="src-tauri/target/release/bundle"

# Also check universal target directory
if [ -d "src-tauri/target/universal-apple-darwin/release/bundle" ]; then
    OUTPUT_DIR="src-tauri/target/universal-apple-darwin/release/bundle"
fi

# DMG
if ls ${OUTPUT_DIR}/dmg/*.dmg 1> /dev/null 2>&1; then
    DMG_FILE=$(ls ${OUTPUT_DIR}/dmg/*.dmg)
    DMG_SIZE=$(du -h "$DMG_FILE" | cut -f1)
    echo -e "  DMG: ${GREEN}${DMG_FILE}${NC} (${DMG_SIZE})"
fi

# App Bundle
if ls ${OUTPUT_DIR}/macos/*.app 1> /dev/null 2>&1; then
    echo -e "  App: ${GREEN}$(ls -d ${OUTPUT_DIR}/macos/*.app)${NC}"
fi

echo ""
echo -e "${GREEN}Done!${NC}"
echo ""
echo "Installation:"
echo "  DMG: Open the .dmg file and drag the app to Applications"
echo "  App: Copy the .app bundle to /Applications"
echo ""
echo "Note: You may need to allow the app in System Preferences > Security & Privacy"
echo "      if macOS blocks it on first run."
