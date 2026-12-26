@echo off
title Werkhalle FPV
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js was not found. Install it from https://nodejs.org and start this file again. & pause & exit /b 1)
node tools\serve.mjs --open
if errorlevel 1 pause
