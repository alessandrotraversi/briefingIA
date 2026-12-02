# F01 — Fundação: spec

Wave 1 · Provê: P-F01-DB, P-F01-AUTH, P-F01-GUARD, P-F01-SEED, P-F01-HARNESS · Consome: —

## Decisões técnicas
- **Runtime**: Node.js 22+ sem dependências npm. HTTP com `node:http`, banco com `node:sqlite` (`DatabaseSync`), hash de senha com `crypto.scryptSync` (salt aleatório de 16 bytes).
  Motivo: a máquina do avaliador tem Node LTS + Docker; zero dependências elimina `npm install` e registry como ponto de falha.
- **Banco**: arquivo SQLite (`DATA_DIR/catraca.db`, `journal_mode=WAL`, `foreign_keys=ON`, `busy_timeout=5000`). Migrações idempotentes em `src/db.js` (`CREATE TABLE IF NOT EXISTS`), executadas no boot.
- **Tabelas desta feature**: `users(id, name, email UNIQUE, password_hash, role CHECK IN ('participant','organizer'), created_at)` e `sessions(id, user_id, created_at)`.
- **Sessão**: cookie `sid` (HttpOnly, SameSite=Lax, Path=/) com token aleatório de 32 bytes guardado em `sessions`. `req.user` é preenchido em toda requisição.
- **Rotas**: `GET/POST /signup`, `GET/POST /login`, `POST /logout`, `GET /health`.
- **Guards** (`src/auth.js`): `requireOrganizer(req,res)` — visitante ⇒ 302 `/login`; participante ⇒ 403 com página "Acesso restrito a organizadores" sem dados; `requireParticipant` — análogo.
- **Seed** (`src/seed.js`): `INSERT ... ON CONFLICT(email) DO NOTHING` de 3 contas; roda no boot do container e por `npm run seed`. Idempotente.
- **Harness**: `compose.yaml` com um serviço `app` (imagem `node:22-alpine`, volume `catraca-data`, porta 3000, healthcheck `/health`). `npm run up` = `docker compose up -d --build --wait`; `npm run down` = `docker compose down --remove-orphans`; `npm run gates` = `scripts/gates.sh` (sintaxe + `node --test`).
- **Roteador e layout**: `src/http.js` (router com parâmetros, parse de form/JSON, cookies) e `src/views.js` (layout, `esc`, formatação de dinheiro/data, rótulos de status).
- **Gateway**: o modo padrão é o simulado (F03); nenhuma variável de chave de pagamento existe.
