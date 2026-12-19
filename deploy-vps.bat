@echo off
rem =====================================================================
rem  YES Print store - send the latest website code from this PC to the VPS
rem  Double-click after you change the website (or unzip an update here).
rem  Sends ONLY the code. Your orders, customers, designs, photos and keys
rem  live in the "data" folder on the VPS and are never touched or sent.
rem =====================================================================
cd /d "%~dp0"
title YES Print - update the VPS
setlocal EnableDelayedExpansion

rem Folder of the store on the VPS (change only if you installed it elsewhere)
set APPDIR=/opt/yesprint-store

where ssh >nul 2>nul || (echo ssh is missing. Windows Settings ^> Apps ^> Optional features ^> add "OpenSSH Client". & pause & exit /b 1)
where tar >nul 2>nul || (echo tar is missing - needs Windows 10 or 11. & pause & exit /b 1)

if not exist vps-target.txt (
  echo.
  echo  First time only: how do you log in to the VPS?
  echo  Example:  root@123.45.67.89    ^(Hostinger hPanel ^> VPS ^> Overview shows the IP^)
  echo.
  set /p T=VPS login:
  if "!T!"=="" (echo Nothing entered. & pause & exit /b 1)
  > vps-target.txt echo !T!
)
set /p TARGET=<vps-target.txt
set PKG=%TEMP%\yesprint-code.tgz

echo.
echo  [1/3] Packing the website code (not the data folder)...
set LIST=server shared vps tools client/src client/public client/index.html client/package.json client/vite.config.js package.json
if exist client\package-lock.json set LIST=!LIST! client/package-lock.json
for %%F in (package-lock.json README.md PAYMENTS.md HOSTING.md) do if exist %%F set LIST=!LIST! %%F
if exist "%PKG%" del "%PKG%"
tar -czf "%PKG%" !LIST! || goto :error

echo  [2/3] Sending it to %TARGET% ...  (type the VPS password if asked)
scp -q "%PKG%" %TARGET%:/tmp/yesprint-code.tgz || goto :error

echo  [3/3] Installing on the VPS and restarting the store... (password again if asked)
ssh -t %TARGET% "sudo tar --no-same-owner -xzf /tmp/yesprint-code.tgz -C %APPDIR% && rm -f /tmp/yesprint-code.tgz && cd %APPDIR% && sudo bash vps/update.sh" || goto :error
del "%PKG%" >nul 2>nul

echo.
echo  ==============================================================
echo   Done. The website and both apps show the update now.
echo   (Customers may need to refresh once.)
echo  ==============================================================
pause
exit /b 0

:error
echo.
echo  FAILED - nothing on the live store was changed if it stopped at step 1 or 2.
echo  Send the message above to Claude.
pause
exit /b 1
