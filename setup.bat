@echo off
rem ============================================================
rem  YES Print store - FIRST-TIME SETUP (run once on a new PC)
rem  Builds the website and creates both Android app projects.
rem  Needs: Node.js 22+ and Android Studio installed, and internet.
rem ============================================================
cd /d "%~dp0"
title YES Print - first-time setup
setlocal EnableDelayedExpansion

where node >nul 2>nul || (echo Node.js is not installed. Get it from https://nodejs.org & pause & exit /b 1)

echo.
echo  ==========================================================
echo   YES Print - first-time setup
echo  ==========================================================
echo.
echo  The Android apps load their screens from the computer/server
echo  that runs the store, so code updates reach phones without a new APK.
echo.
echo  Addresses of this computer on your Wi-Fi:
for /f "tokens=2 delims=:" %%i in ('ipconfig ^| findstr /c:"IPv4"') do for /f "tokens=1" %%j in ("%%i") do echo     http://%%j:8080
echo.
echo  - Testing in the office: type one of the addresses above
echo  - Live server: type e.g. https://www.yesprintit.com
echo.
set /p APIURL=Store address for the apps: 
if "!APIURL!"=="" (echo No address entered. & pause & exit /b 1)
if "!APIURL:~-1!"=="/" set APIURL=!APIURL:~0,-1!

node mobile\set-address.mjs "!APIURL!" || goto :error
echo   Saved: apps will use !APIURL!

echo.
echo [1/4] Installing website tools (1-2 minutes)...
call npm --prefix client install || goto :error

echo.
echo [2/4] Building the website...
call npm --prefix client run build || goto :error

echo.
echo [3/4] Customer app...
call :app customer || goto :error

echo.
echo [4/4] Admin app...
call :app admin || goto :error

echo.
echo  ==========================================================
echo   Setup finished!
echo.
echo   Next:
echo   1. Double-click start.bat  (first time it creates the admin
echo      login - use reset-admin.bat to set your own password)
echo   2. To make test APKs, in mobile\customer and mobile\admin run:
echo        npm run open
echo      then in Android Studio: Build ^> Generate App Bundles or APKs
echo      ^> Generate APKs
echo  ==========================================================
pause
exit /b 0

:app
pushd "mobile\%1"
call npm install
if errorlevel 1 (popd & exit /b 1)
if "%1"=="customer" (call npm --prefix ..\..\client run build:app) else (call npm --prefix ..\..\client run build:admin)
if errorlevel 1 (popd & exit /b 1)
if not exist "android" (
  call npx cap add android
  if errorlevel 1 (popd & exit /b 1)
)
call npx @capacitor/assets generate --android
if errorlevel 1 echo   (App icons could not be generated - the app still works. See ANDROID.md step 6.)
call npx cap sync android
if errorlevel 1 (popd & exit /b 1)
popd
exit /b 0

:error
echo.
echo  Setup FAILED - see the error above. Send a screenshot of this window for help.
pause
exit /b 1
