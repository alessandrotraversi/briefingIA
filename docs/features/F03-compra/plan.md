# F03 — Compra e gateway: plano

1. Migrações `tickets`, `payments` e triggers de capacidade.
2. `src/gateway.js`: tabela de respostas por final de cartão + escala.
3. `src/tickets.js`: `seats`, `purchase`, `getTicket`, `applyGatewayResult`, worker; registra `app.seats` e `app.tickets`.
4. Slot `buy` e rota `POST /events/:id/purchase`; página `/my-tickets`.
5. `test/f03.test.js`: pendente → confirmado, recusado libera vaga, cartão inválido, esgotado, concorrência (30 compras via serviço HTTP), preço gravado, Meus ingressos, guarda de resposta tardia.
