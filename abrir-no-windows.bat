@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Prestacao de contas
if not exist package.json (
  echo Extraia o ZIP inteiro antes de abrir este arquivo.
  pause
  exit /b 1
)
where node >nul 2>nul
if errorlevel 1 (
  echo Falta o Node.js. Instale a versao LTS em https://nodejs.org e abra este arquivo de novo.
  pause
  exit /b 1
)
node -e "process.exit(+process.versions.node.split('.')[0]>=20?0:1)"
if errorlevel 1 (
  echo O Node.js deste computador e antigo. Instale a versao LTS em https://nodejs.org
  pause
  exit /b 1
)
if not exist node_modules\unpdf (
  echo Preparando pela primeira vez. Leva alguns instantes...
  call npm install --omit=dev --no-audit --no-fund
  if errorlevel 1 (
    echo Nao foi possivel baixar os componentes. Verifique a internet ou o proxy da rede.
    pause
    exit /b 1
  )
)
echo Abrindo no navegador. Deixe esta janela aberta enquanto usar.
node server/index.js --demo --abrir
pause
