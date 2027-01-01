@echo off
title Sky Pauls - servidor
cd /d "%~dp0"
set "NODE=%~dp0runtime\node\node.exe"
if not exist "%NODE%" set "NODE=node"
"%NODE%" -v >nul 2>&1 || (echo Instala Node.js desde https://nodejs.org y vuelve a abrir este archivo. & pause & exit /b 1)
if not exist node_modules (
  if exist "%~dp0runtime\node\npm.cmd" (set "PATH=%~dp0runtime\node;%PATH%")
  call npm install --no-audit --no-fund
)
if "%PORT%"=="" set "PORT=3000"
start "" /b cmd /c "timeout /t 2 /nobreak >nul & start http://localhost:%PORT%"
"%NODE%" server\index.js
pause
