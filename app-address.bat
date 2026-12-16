@echo off
rem ============================================================
rem  YES Print - change the store address used by the Android apps
rem  Use when the server PC's address changes (new Wi-Fi) or when
rem  you move to the live server. Then build both APKs once.
rem ============================================================
cd /d "%~dp0"
title YES Print - app address
setlocal EnableDelayedExpansion
echo.
echo  Addresses of this computer on your Wi-Fi:
for /f "tokens=2 delims=:" %%i in ('ipconfig ^| findstr /c:"IPv4"') do for /f "tokens=1" %%j in ("%%i") do echo     http://%%j:8080
echo.
echo  Or the live server, e.g. https://www.yesprintit.com
echo.
set /p APIURL=New store address for the apps: 
if "!APIURL!"=="" (echo No address entered. & pause & exit /b 1)
echo.
echo  Mode:  1 = LIVE   (screens load from the server - no new APK for code updates)  [recommended]
echo         2 = PACKED (screens inside the APK - use for the Play Store release)
set /p MODE=Choose 1 or 2 (Enter = 1): 
set FLAG=
if "!MODE!"=="2" set FLAG=--packed
node mobile\set-address.mjs "!APIURL!" !FLAG! || goto :error
call :app customer || goto :error
call :app admin || goto :error
echo.
echo  Done. Now build BOTH APKs once in Android Studio and reinstall them:
echo    mobile\customer: npm run open   then Build ^> Generate APKs
echo    mobile\admin:    npm run open   then Build ^> Generate APKs
pause
exit /b 0

:app
if not exist "mobile\%1\android" (echo   %1 app not set up yet - run setup.bat first & exit /b 0)
pushd "mobile\%1"
call npm run sync
if errorlevel 1 (popd & exit /b 1)
popd
exit /b 0

:error
echo.
echo  FAILED - see the error above.
pause
exit /b 1
