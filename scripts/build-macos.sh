#!/bin/bash
# build-macos.sh
# macOS Installer Build Script for Neovim Config GUI
# Requires: Node.js, Rust, Xcode Command Line Tools

set -e

echo "========================================"
echo " Neovim Config GUI - macOS Build"
echo " Version: 0.1.0"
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

# Check architecture
ARCH=$(uname -m)
echo -e "  Architecture: ${GREEN}${ARCH}${NC}"

# Add Rust targets for universal binary (optional)
echo ""
echo -e "${YELLOW}[2/5] Checking Rust targets...${NC}"

if [[ "$ARCH" == "arm64" ]]; then
    # On Apple Silicon, optionally add x86_64 target for universal binary
    if ! rustup target list --installed | grep -q "x86_64-apple-darwin"; then
        echo "  Adding x86_64-apple-darwin target for universal binary..."
        rustup target add x86_64-apple-darwin
    fi
    echo -e "  Targets: ${GREEN}arm64, x86_64 (universal)${NC}"
else
    # On Intel, optionally add arm64 target
    if ! rustup target list --installed | grep -q "aarch64-apple-darwin"; then
        echo "  Adding aarch64-apple-darwin target for universal binary..."
        rustup target add aarch64-apple-darwin
    fi
    echo -e "  Targets: ${GREEN}x86_64, arm64 (universal)${NC}"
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

# Build options
BUILD_ARGS=""

# Ask for universal binary (optional)
read -p "Build universal binary (Intel + Apple Silicon)? (y/N) " -n 1 -r
echo
if [[ $REPLY =~ ^[Yy]$ ]]; then
    BUILD_ARGS="--target universal-apple-darwin"
    echo "  Building universal binary..."
fi

npm run tauri build -- $BUILD_ARGS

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
