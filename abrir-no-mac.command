#!/bin/bash
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null || ! node -e "process.exit(+process.versions.node.split('.')[0]>=20?0:1)"; then
  echo "Instale o Node.js, versão LTS, em https://nodejs.org e abra este arquivo de novo."; exit 1
fi
if [ ! -d node_modules/unpdf ]; then
  echo "Preparando pela primeira vez. Leva alguns instantes..."
  npm install --omit=dev --no-audit --no-fund || { echo "Não foi possível baixar os componentes. Verifique a internet."; exit 1; }
fi
echo "Abrindo no navegador. Deixe esta janela aberta enquanto usar."
node server/index.js --demo --abrir
