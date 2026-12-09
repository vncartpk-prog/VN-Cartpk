@echo off
echo ===================================================
echo   VN Cart - Windows 10 Desktop Installer Builder
echo ===================================================
echo.
echo [1/4] Checking Node.js dependencies...
call npm install
if errorlevel 1 exit /b 1

echo [2/4] Installing Electron packager tools...
call npm install --save-dev electron@^35.0.0 electron-builder@^26.0.0
if errorlevel 1 exit /b 1

echo [3/4] Preparing app icon and bundling backend + UI...
if not exist build mkdir build
copy /Y src\assets\images\vncart_app_logo_1796794221299.jpg build\icon.png >nul
call npm run electron:build:win
if errorlevel 1 exit /b 1

echo.
echo [4/4] Done! Find your Windows 10 installer (.exe) inside dist-electron\
pause
