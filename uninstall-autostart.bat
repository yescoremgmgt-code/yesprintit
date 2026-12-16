@echo off
rem YES Print - stop running the store automatically
cd /d "%~dp0"
net session >nul 2>&1 || (
  echo Asking Windows for administrator permission...
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
title YES Print - stop running the store automatically
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\autostart.ps1" -Action uninstall
echo.
pause
