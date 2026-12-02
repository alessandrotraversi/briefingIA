# F02 — Eventos: plano

1. Migração da tabela `events` em `src/db.js`.
2. `src/events.js`: parsing/validação (`parseEventForm`), serviço e rotas.
3. Slots (`app.slots`) e provedor `app.seats` padrão (ocupadas = 0) em `src/server.js`.
4. Vitrine `/` e página pública `/events/:id` com slot `buy`.
5. Página de gestão com edição, publicação e slots.
6. `test/f02.test.js`: criação, validação, data passada, rascunho × publicado na vitrine, isolamento entre organizadores, aumento/redução de lotação.
