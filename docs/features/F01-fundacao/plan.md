# F01 — Fundação: plano

1. `package.json` com scripts `up`, `down`, `gates`, `dev`, `seed`, `test`; `engines.node >= 22.13`.
2. `src/http.js`: router, parsing de corpo (urlencoded e JSON com limite de 100 kB), cookies, helpers `html/json/redirect`.
3. `src/views.js`: layout com menu conforme papel, escape de HTML, formatação.
4. `src/db.js`: abertura e migrações; função `tx(db, fn)` com `BEGIN IMMEDIATE`.
5. `src/auth.js`: hash de senha, sessões, rotas de cadastro/login/logout, guards.
6. `src/seed.js`: contas A, B e participante (idempotente).
7. `src/server.js`: `createApp(opts)` que registra módulos de feature; `main` sobe na porta 3000 e roda a seed.
8. `Dockerfile` + `compose.yaml` + `scripts/gates.sh`; `.dockerignore`.
9. `test/helpers.js` (sobe app em porta aleatória com banco temporário, cliente com cookie jar) e `test/f01.test.js`.
10. `AGENTS.md`, `CLAUDE.md` (aponta para AGENTS.md), README inicial, `project-state.json`.
