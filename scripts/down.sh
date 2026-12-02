#!/bin/sh
# Derruba tudo que o up iniciou (containers e rede). O volume de dados é mantido;
# use `npm run down -- --volumes` para apagar também os dados.
set -e
cd "$(dirname "$0")/.."
docker compose down --remove-orphans "$@"
