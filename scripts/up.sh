#!/bin/sh
# Sobe tudo (build + container + seed no boot) e espera o healthcheck.
set -e
cd "$(dirname "$0")/.."
docker compose up -d --build --wait
echo ""
echo "Catraca no ar: WEB=http://localhost:3000  API=http://localhost:3000"
echo "Credenciais e chave de parceiro: veja o README."
