@echo off
chcp 65001 >nul
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0accept-wxnav04.ps1"
set EXITCODE=%ERRORLEVEL%
echo.
if not "%EXITCODE%"=="0" echo 验收未完成，错误码 %EXITCODE%
pause
exit /b %EXITCODE%
