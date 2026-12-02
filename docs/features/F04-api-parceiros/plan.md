# F04 — API de parceiros: plano

1. Branch `feat/F04-api-parceiros` em worktree própria.
2. `src/partner-api.js` com middleware de chave e as três rotas; registro em `src/server.js`.
3. `test/f04.test.js`: contrato de campos, 401 nas 3 rotas (sem chave e chave errada), 422/404/409 na ordem, 404 ticket, consulta de ingresso da vitrine, 30 compras simultâneas em 2 eventos ⇒ 5×202 + 25×409.
4. PR para `main`.
