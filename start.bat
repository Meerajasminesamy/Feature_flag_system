
@echo off
cd /d "%~dp0"

echo Starting Feature Flag Management System...

start "Feature Flag Server" cmd /k "npm.cmd start"

timeout /t 5 /nobreak >nul

start "" http://localhost:5000/

