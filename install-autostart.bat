@echo off
rem YES Print - run the store automatically with Windows
cd /d "%~dp0"
net session >nul 2>&1 || (
  echo Asking Windows for administrator permission...
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
title YES Print - run the store automatically with Windows
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\autostart.ps1" -Action install
echo.
pause
