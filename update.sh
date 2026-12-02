#!/usr/bin/env bash
set -Eeuo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")"

if [[ ! -f .env.prod ]]; then
  echo "Arquivo .env.prod ausente. Copie .env.prod.example e configure os segredos e o IP." >&2
  exit 1
fi

if ! git diff --quiet || ! git diff --cached --quiet; then
  echo "O repositorio tem alteracoes locais. Salve-as antes de atualizar." >&2
  exit 1
fi

compose=(docker compose --env-file .env.prod -f docker-compose.prod.yml)

echo "Validando configuracao atual..."
"${compose[@]}" config --quiet

echo "Atualizando codigo..."
git pull --ff-only

echo "Validando configuracao atualizada..."
"${compose[@]}" config --quiet

echo "Atualizando imagens base..."
"${compose[@]}" pull mongo waha

echo "Reconstruindo e iniciando servicos..."
"${compose[@]}" up -d --build --wait

echo "Atualizacao concluida. Estado dos servicos:"
"${compose[@]}" ps
