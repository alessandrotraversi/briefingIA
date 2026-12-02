# F06 — Cancelamento: plano

1. Branch `feat/F06-cancelamento` em worktree própria.
2. `src/cancel.js` (`cancelEvent(db, event)` + rota + slot).
3. `test/f06.test.js`: cancela publicado, confirmados→estornados, pendentes→cancelados, resposta tardia (cartão 0003 com escala) não altera, some da vitrine/API, compra ⇒ event_not_available, edição/publicação ⇒ 409, B não cancela evento de A, vagas = 0.
4. PR para `main`.
