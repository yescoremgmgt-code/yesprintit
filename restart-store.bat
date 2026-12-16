@echo off
rem YES Print - restart the background store
cd /d "%~dp0"
net session >nul 2>&1 || (
  echo Asking Windows for administrator permission...
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
title YES Print - restart the background store
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\autostart.ps1" -Action restart
echo.
pause
