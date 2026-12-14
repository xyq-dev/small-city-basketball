@echo off
chcp 65001 >nul
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0accept-full.ps1"
set EXITCODE=%ERRORLEVEL%
echo.
if "%EXITCODE%"=="2" echo WeChat DevTools was not found. Import the directory printed above. Exit code 2.
if not "%EXITCODE%"=="0" if not "%EXITCODE%"=="2" echo Acceptance did not finish. Exit code %EXITCODE%. Read the Chinese messages above.
pause
exit /b %EXITCODE%
