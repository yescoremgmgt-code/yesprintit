@echo off
rem Reset or create an admin login for the YES Print store.
cd /d "%~dp0"
title YES Print - reset admin password
echo.
echo  Reset admin password
echo  --------------------
set /p EMAIL=Admin email (press Enter for admin@yesprintit.com): 
if "%EMAIL%"=="" set EMAIL=admin@yesprintit.com
set /p PASS=New password (at least 8 characters): 
node --no-warnings server\reset-admin.js "%EMAIL%" "%PASS%"
echo.
echo Now log in at http://localhost:8080/admin with %EMAIL%
pause
