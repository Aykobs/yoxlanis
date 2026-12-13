@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js kurulu degil. https://nodejs.org adresinden LTS surumunu kur, sonra tekrar ac. & pause & exit /b)
start "" http://localhost:3000
node server.js
pause
