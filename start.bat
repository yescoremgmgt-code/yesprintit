@echo off
rem ============================================================
rem  YES Print store - start the server and open the web portal
rem  Double-click this file. Keep the black window open while
rem  the store is in use. Close it (or press Ctrl+C) to stop.
rem ============================================================
cd /d "%~dp0"
title YES Print store

where node >nul 2>nul || (echo Node.js is not installed. Get it from https://nodejs.org & pause & exit /b 1)

rem Already running in the background (install-autostart.bat)? Then just open the portal.
netstat -ano | findstr /r /c:":8080 .*LISTENING" >nul && (
  echo.
  echo  The store is already running in the background.
  echo  Opening http://localhost:8080/admin ...
  start "" http://localhost:8080/admin
  timeout /t 3 >nul
  exit /b 0
)

if not exist "client\dist\index.html" (
  echo Website not built yet - building it once, please wait...
  if not exist "client\node_modules" call npm --prefix client install || goto :error
  call npm --prefix client run build || goto :error
)

echo.
echo  ==========================================================
echo   YES Print store is starting...
echo.
echo   On this computer:
echo     Store        http://localhost:8080
echo     Web portal   http://localhost:8080/admin
echo.
echo   For the team on the office Wi-Fi:
for /f "tokens=2 delims=:" %%i in ('ipconfig ^| findstr /c:"IPv4"') do for /f "tokens=1" %%j in ("%%i") do echo     http://%%j:8080/admin
echo  ==========================================================
echo.

rem open the portal in the browser after the server has had 3 seconds to start
start "" cmd /c "timeout /t 3 >nul & start http://localhost:8080/admin"

call npm start
pause
exit /b 0

:error
echo.
echo Could not start - see the error above.
pause
exit /b 1
