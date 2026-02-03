# build-windows.ps1
# Windows Installer Build Script for Neovim Config GUI
# Requires: Node.js, Rust, Visual Studio Build Tools

$ErrorActionPreference = "Stop"

Write-Host "========================================" -ForegroundColor Cyan
Write-Host " Neovim Config GUI - Windows Build" -ForegroundColor Cyan
Write-Host " Version: 0.1.0" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

# Check prerequisites
Write-Host "[1/5] Checking prerequisites..." -ForegroundColor Yellow

# Node.js
if (!(Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Host "Error: Node.js is not installed" -ForegroundColor Red
    Write-Host "Download from: https://nodejs.org/" -ForegroundColor Gray
    exit 1
}
$nodeVersion = node --version
Write-Host "  Node.js: $nodeVersion" -ForegroundColor Green

# Rust
if (!(Get-Command rustc -ErrorAction SilentlyContinue)) {
    Write-Host "Error: Rust is not installed" -ForegroundColor Red
    Write-Host "Download from: https://rustup.rs/" -ForegroundColor Gray
    exit 1
}
$rustVersion = rustc --version
Write-Host "  Rust: $rustVersion" -ForegroundColor Green

# npm
if (!(Get-Command npm -ErrorAction SilentlyContinue)) {
    Write-Host "Error: npm is not installed" -ForegroundColor Red
    exit 1
}

Write-Host ""
Write-Host "[2/5] Installing dependencies..." -ForegroundColor Yellow
npm install
if ($LASTEXITCODE -ne 0) { exit 1 }

Write-Host ""
Write-Host "[3/5] Building frontend..." -ForegroundColor Yellow
npm run build
if ($LASTEXITCODE -ne 0) { exit 1 }

Write-Host ""
Write-Host "[4/5] Building Tauri application..." -ForegroundColor Yellow
Write-Host "  This may take several minutes on first build..." -ForegroundColor Gray
npm run tauri build
if ($LASTEXITCODE -ne 0) { exit 1 }

Write-Host ""
Write-Host "[5/5] Build complete!" -ForegroundColor Green
Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host " Output files:" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan

$outputDir = "src-tauri\target\release\bundle"

# MSI Installer
$msiPath = Get-ChildItem -Path "$outputDir\msi\*.msi" -ErrorAction SilentlyContinue
if ($msiPath) {
    Write-Host "  MSI: $($msiPath.FullName)" -ForegroundColor White
}

# NSIS Installer
$nsisPath = Get-ChildItem -Path "$outputDir\nsis\*.exe" -ErrorAction SilentlyContinue
if ($nsisPath) {
    Write-Host "  NSIS: $($nsisPath.FullName)" -ForegroundColor White
}

Write-Host ""
Write-Host "Done!" -ForegroundColor Green
