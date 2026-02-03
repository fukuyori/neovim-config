#!/bin/bash
# build-linux.sh
# Linux Installer Build Script for Neovim Config GUI
# Requires: Node.js, Rust, build-essential, libwebkit2gtk-4.1-dev, etc.

set -e

echo "========================================"
echo " Neovim Config GUI - Linux Build"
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
echo -e "${YELLOW}[1/6] Checking prerequisites...${NC}"

# Node.js
if ! command -v node &> /dev/null; then
    echo -e "${RED}Error: Node.js is not installed${NC}"
    echo "Install with: curl -fsSL https://deb.nodesource.com/setup_lts.x | sudo -E bash - && sudo apt-get install -y nodejs"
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

# Check Linux dependencies
echo ""
echo -e "${YELLOW}[2/6] Checking system dependencies...${NC}"

MISSING_DEPS=""

# Check for required packages (Ubuntu/Debian)
check_package() {
    if ! dpkg -l | grep -q "^ii  $1 "; then
        MISSING_DEPS="$MISSING_DEPS $1"
    fi
}

if command -v dpkg &> /dev/null; then
    check_package "libwebkit2gtk-4.1-dev"
    check_package "libappindicator3-dev"
    check_package "librsvg2-dev"
    check_package "patchelf"
    
    if [ -n "$MISSING_DEPS" ]; then
        echo -e "${RED}Missing packages:${NC}$MISSING_DEPS"
        echo ""
        echo "Install with:"
        echo -e "${CYAN}sudo apt update && sudo apt install -y$MISSING_DEPS${NC}"
        echo ""
        read -p "Install now? (y/N) " -n 1 -r
        echo
        if [[ $REPLY =~ ^[Yy]$ ]]; then
            sudo apt update && sudo apt install -y $MISSING_DEPS
        else
            exit 1
        fi
    else
        echo -e "  System dependencies: ${GREEN}OK${NC}"
    fi
else
    echo -e "  ${YELLOW}Warning: Cannot check packages (not Debian/Ubuntu)${NC}"
    echo "  Required: libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev patchelf"
fi

# Install npm dependencies
echo ""
echo -e "${YELLOW}[3/6] Installing npm dependencies...${NC}"
npm install

# Build frontend
echo ""
echo -e "${YELLOW}[4/6] Building frontend...${NC}"
npm run build

# Build Tauri
echo ""
echo -e "${YELLOW}[5/6] Building Tauri application...${NC}"
echo "  This may take several minutes on first build..."
npm run tauri build

# Output
echo ""
echo -e "${YELLOW}[6/6] Build complete!${NC}"
echo ""
echo -e "${CYAN}========================================${NC}"
echo -e "${CYAN} Output files:${NC}"
echo -e "${CYAN}========================================${NC}"

OUTPUT_DIR="src-tauri/target/release/bundle"

# AppImage
if ls ${OUTPUT_DIR}/appimage/*.AppImage 1> /dev/null 2>&1; then
    echo -e "  AppImage: ${GREEN}$(ls ${OUTPUT_DIR}/appimage/*.AppImage)${NC}"
fi

# Deb
if ls ${OUTPUT_DIR}/deb/*.deb 1> /dev/null 2>&1; then
    echo -e "  Deb: ${GREEN}$(ls ${OUTPUT_DIR}/deb/*.deb)${NC}"
fi

# RPM (if available)
if ls ${OUTPUT_DIR}/rpm/*.rpm 1> /dev/null 2>&1; then
    echo -e "  RPM: ${GREEN}$(ls ${OUTPUT_DIR}/rpm/*.rpm)${NC}"
fi

echo ""
echo -e "${GREEN}Done!${NC}"
echo ""
echo "Installation:"
echo "  AppImage: chmod +x *.AppImage && ./*.AppImage"
echo "  Deb:      sudo dpkg -i *.deb"
