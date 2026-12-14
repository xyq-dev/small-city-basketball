@echo off
chcp 65001 >nul
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0accept-wxnav04.ps1"
set EXITCODE=%ERRORLEVEL%
echo.
if not "%EXITCODE%"=="0" echo Acceptance did not finish. Exit code %EXITCODE%. Read the Chinese messages above.
pause
exit /b %EXITCODE%
