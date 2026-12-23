@echo off
chcp 65001 >nul
title Server - Board Team
echo ============================================
echo   Board - Team print shop server
echo ============================================
echo.

where python >nul 2>nul
if %errorlevel% neq 0 (
  echo [X] Python not found!
  echo     Install it from https://www.python.org/downloads/
  echo     and check "Add Python to PATH" during install.
  echo.
  pause
  exit /b 1
)

echo [OK] Starting server...
echo.
echo   Open in your browser:  http://localhost:8000
echo.
echo   Other computers in the office network: open http://COMPUTER-IP:8000
echo   (find the IP by typing "ipconfig" in this window and looking at IPv4 Address)
echo.
echo   Keep this window OPEN while using the app.
echo   To stop: close this window or press Ctrl+C.
echo.
python server.py
pause
