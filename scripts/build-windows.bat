@echo off
REM build-windows.bat
REM Windows Installer Build Script for Neovim Config GUI
REM Requires: Node.js, Rust, Visual Studio Build Tools

echo ========================================
echo  Neovim Config GUI - Windows Build
echo  Version: 0.1.0
echo ========================================
echo.

REM Check Node.js
where node >nul 2>nul
if %ERRORLEVEL% neq 0 (
    echo Error: Node.js is not installed
    echo Download from: https://nodejs.org/
    exit /b 1
)
echo [OK] Node.js found

REM Check Rust
where rustc >nul 2>nul
if %ERRORLEVEL% neq 0 (
    echo Error: Rust is not installed
    echo Download from: https://rustup.rs/
    exit /b 1
)
echo [OK] Rust found

echo.
echo [1/3] Installing dependencies...
call npm install
if %ERRORLEVEL% neq 0 exit /b 1

echo.
echo [2/3] Building frontend...
call npm run build
if %ERRORLEVEL% neq 0 exit /b 1

echo.
echo [3/3] Building Tauri application...
echo This may take several minutes on first build...
call npm run tauri build
if %ERRORLEVEL% neq 0 exit /b 1

echo.
echo ========================================
echo  Build complete!
echo ========================================
echo.
echo Output directory: src-tauri\target\release\bundle
echo   - MSI installer:  bundle\msi\
echo   - NSIS installer: bundle\nsis\
echo.
pause
