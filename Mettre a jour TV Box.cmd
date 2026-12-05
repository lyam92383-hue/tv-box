@echo off
rem TV Box - mise a jour depuis GitHub
cd /d "%~dp0"
if not exist ".git" (
  echo Ce dossier n'a pas ete installe avec git.
  echo Retelecharge la derniere version sur GitHub, puis relance "Installer TV Box.cmd".
  pause
  exit /b 1
)
taskkill /im "TV Box.exe" /f >nul 2>&1
git pull --ff-only
echo.
echo TV Box est a jour. Relance-le depuis l'icone du Bureau.
pause
