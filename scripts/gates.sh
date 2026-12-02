#!/bin/sh
# Gates do projeto: versão do Node, sintaxe, compose válido (se houver Docker) e testes automatizados.
set -e
cd "$(dirname "$0")/.."
echo "== gate 1: Node >= 22.13"
node -e "const [a,b]=process.versions.node.split('.').map(Number); if(a<22||(a===22&&b<13)){console.error('Node '+process.versions.node+' < 22.13');process.exit(1)} console.log('node '+process.versions.node)"
echo "== gate 2: sintaxe"
for f in src/*.js test/*.js scripts/*.js; do if [ -f "$f" ]; then node --check "$f"; fi; done
echo "ok"
echo "== gate 3: compose.yaml"
if command -v docker >/dev/null 2>&1 && docker compose version >/dev/null 2>&1; then docker compose config -q && echo "ok"; else echo "docker ausente: pulado"; fi
echo "== gate 4: testes automatizados (node --test)"
node --disable-warning=ExperimentalWarning --test --test-concurrency=1 'test/*.test.js'
