@echo off
rem ============================================================
rem  YES Print store - apply an update
rem  1. Stop the store (close the start.bat window)
rem  2. Unzip the update into this folder and choose "Replace"
rem  3. Double-click this file
rem  It rebuilds the website and refreshes both Android apps.
rem  Your data (orders, products, uploads) and .env files are not touched.
rem ============================================================
cd /d "%~dp0"
title YES Print update

where node >nul 2>nul || (echo Node.js is not installed. Get it from https://nodejs.org & pause & exit /b 1)

echo.
echo [1/3] Website tools...
call npm --prefix client install || goto :error

echo.
echo [2/3] Building the website...
call npm --prefix client run build || goto :error

echo.
echo [3/3] Updating the Android apps...
call :app customer || goto :error
call :app admin || goto :error

rem If the store runs in the background (auto-start), restart it so the update takes effect
schtasks /query /tn "YES Print Store" >nul 2>&1 && (
  echo.
  echo  Restarting the background store - click Yes if Windows asks for permission...
  powershell -NoProfile -Command "Start-Process -FilePath '%~dp0restart-store.bat' -Verb RunAs -Wait"
)

echo.
echo  ==========================================================
echo   Update finished.
echo   - Double-click start.bat to run the store.
echo   - Apps in LIVE mode get this update automatically the next
echo     time they are opened - no new APK needed.
echo   - Only if I say "new APK needed": in mobile\customer and
echo     mobile\admin run  npm run open  then Build ^> Generate APKs.
echo  ==========================================================
pause
exit /b 0

:app
if not exist "mobile\%1\android" (
  echo       %1 app: not set up yet - skipped ^(see ANDROID.md step 3^)
  exit /b 0
)
echo       %1 app...
pushd "mobile\%1"
call npm install
if errorlevel 1 (popd & exit /b 1)
call npm run sync
if errorlevel 1 (popd & exit /b 1)
popd
exit /b 0

:error
echo.
echo  Update FAILED - see the error above. Send a screenshot of this window for help.
pause
exit /b 1
