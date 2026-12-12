@echo off
if "%~1"=="" (
 echo Drop a Tenhou yearly ZIP onto this file.
) else (
 powershell.exe -NoProfile -File "%~dp0import-year.ps1" -Archive "%~f1"
)
pause
