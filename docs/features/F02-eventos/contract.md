# F02 — Eventos: contrato

## Pré-requisitos
- Produto rodando (`npm run up` ou `DATA_DIR=$(mktemp -d) node src/server.js`); `$WEB=http://localhost:3000`.
- Sessões obtidas com `curl -c/-b` via `POST /login` (contas da seed no README).

## Itens verificáveis
| ID | Verificação | Esperado |
|---|---|---|
| C-F02-01 | Como A, `POST /organizer/events/new` com nome, `startsAt` do mês seguinte, local, capacity=2, price=100,00 | 302 para `/organizer/events/evt_*` |
| C-F02-02 | Mesmo POST com `capacity=0`, depois `price=0` | 422 com "Lotação" / "Preço" na mensagem; nenhum evento criado |
| C-F02-03 | POST com `startsAt` de ontem; e edição de evento existente para ontem | 422 "A data de início precisa estar no futuro" nos dois |
| C-F02-04 | `GET /` deslogado após criar (rascunho) | nome do evento ausente |
| C-F02-05 | `POST /organizer/events/:id/publish` → `GET /` | nome presente; status "Publicado" na página de gestão |
| C-F02-06 | `GET /organizer/events/:id` como A | 200 com formulário de edição e botão publicar (URL própria) |
| C-F02-07 | Editar capacity para valor maior | 302 e nova lotação exibida |
| C-F02-08 | Com vagas ocupadas (após F03: 2 compras pendentes), editar capacity para 1 | 422 "A lotação não pode ser menor que as vagas ocupadas (2)" — coberto por teste automatizado com provedor de vagas |
| C-F02-09 | Como B, `GET /organizer` e `GET /organizer/events/<id de A>` | lista sem o evento de A; 404 sem o nome do evento |
| C-F02-10 | Como participante, `GET /organizer/events/new`; deslogado, `GET /organizer/events/<id>` | 403 sem dados; 302 `/login` |
| C-F02-11 | `node --test test/f02.test.js` | todos passam |

## Mapeamento critério → itens
| Critério | Itens |
|---|---|
| F02-AC01 | C-F02-01, C-F02-02 |
| F02-AC02 | C-F02-03 |
| F02-AC03 | C-F02-04, C-F02-05 |
| F02-AC04 | C-F02-06 |
| F02-AC05 | C-F02-07, C-F02-08, C-F02-11 |
| F02-AC06 | C-F02-09 |
| CF-01 | C-F02-10, C-F02-01 |
