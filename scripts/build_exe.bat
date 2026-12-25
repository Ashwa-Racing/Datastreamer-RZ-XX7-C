@echo off
setlocal
cd /d "%~dp0.."
echo Building AshwaDAQ.exe...
python -m PyInstaller --noconfirm --clean packaging\AshwaDAQ.spec
if errorlevel 1 (
  echo Build failed. Install the build tool with: python -m pip install -r requirements-build.txt
  pause
  exit /b 1
)
echo.
echo Built successfully: "%cd%\dist\AshwaDAQ.exe"
echo Logs will automatically save to "telemetry_logs\" beside AshwaDAQ.exe.
pause
