@echo off
rem Keeps the YES Print store running: restarts it within seconds if it ever stops.
rem Started automatically by Windows after install-autostart.bat. Output goes to data\server.log
cd /d "%~dp0"
if not exist data mkdir data
:loop
for %%A in ("data\server.log") do if %%~zA GTR 10485760 move /y "data\server.log" "data\server-old.log" >nul
echo [%date% %time%] Starting YES Print store >> data\server.log
node --no-warnings server\index.js >> data\server.log 2>&1
echo [%date% %time%] Store stopped (code %errorlevel%) - restarting in 5 seconds >> data\server.log
ping -n 6 127.0.0.1 >nul
goto loop
