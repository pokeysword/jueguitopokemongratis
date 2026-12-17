@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0"
title Cerrar servidor - Pokemon: La Senda Esmeralda
if "%PORT%"=="" set PORT=8080
set FOUND=0
for /f "tokens=5" %%a in ('netstat -ano ^| findstr /r /c:":%PORT% .*LISTENING"') do (
  taskkill /PID %%a /F >nul 2>&1
  if !errorlevel! equ 0 (
    echo Servidor detenido ^(PID %%a, puerto %PORT%^).
    set FOUND=1
  )
)
if "!FOUND!"=="0" echo No hay ningun servidor escuchando en el puerto %PORT%.
timeout /t 3 >nul
