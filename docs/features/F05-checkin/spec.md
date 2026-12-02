# F05 — Check-in: spec

Wave 4 (paralela) · Provê: P-F05-CHK · Consome: P-F02-PAGE, P-F02-EVT, P-F03-TKT

## Decisões técnicas
- Módulo `src/checkin.js`, registrado em `src/server.js`; preenche o slot `checkin` da página de gestão com um formulário (campo `code`) e, quando houver, a última mensagem (`?checkin=<chave>` após o POST, padrão PRG).
- **Rota** `POST /organizer/events/:id/checkin` (guard `requireOrganizer` + `getOwnedEvent`; não dono ⇒ 404 sem dados).
- **Algoritmo (R10)**, código normalizado (`trim().toUpperCase()`), primeira condição verdadeira:
  1. ingresso não existe **ou** `ticket.event_id != event.id` ⇒ "Ingresso inválido para este evento" (`invalid`);
  2. `event.status == 'cancelled'` ⇒ "Evento cancelado" (`cancelled`);
  3. `ticket.status != 'confirmed'` ⇒ "Ingresso não confirmado" (`not_confirmed`);
  4. `ticket.checked_in == 1` ⇒ "Ingresso já utilizado" (`used`);
  5. senão `UPDATE tickets SET checked_in=1, checked_in_at=now WHERE id=? AND checked_in=0 AND status='confirmed'` ⇒ "Entrada liberada" (`ok`). Se o UPDATE não alterar linha (corrida), responde "Ingresso já utilizado".
- O campo continua disponível em evento cancelado; a lista acima vale (passo 2 devolve "Evento cancelado").
- A mensagem aparece na página em um elemento `<p class="checkin-result" data-result="<chave>">`.
