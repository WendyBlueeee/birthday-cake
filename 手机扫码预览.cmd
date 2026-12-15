@echo off
setlocal
cd /d "%~dp0"
where.exe node >nul 2>nul
if errorlevel 1 (
    echo Please install Node.js 22.12 or newer.
    pause
    exit /b 1
)
node scripts/phone.mjs --show
if errorlevel 1 pause
