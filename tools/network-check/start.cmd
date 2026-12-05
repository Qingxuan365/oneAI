@echo off
cd /d "%~dp0"
if not exist "%~dp0target\release\local-network-check.exe" (
  echo Build first: cargo build --release
  pause
  exit /b 1
)
start "" "%~dp0target\release\local-network-check.exe"
