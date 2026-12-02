# F07 — Painel: contrato

## Pré-requisitos
- Produto rodando; A logado; `$KEY` do README. Evento E1 de A (lotação 2, R$ 100,00) publicado.

## Itens verificáveis
| ID | Verificação | Esperado |
|---|---|---|
| C-F07-01 | `GET /organizer/events/E1` | `<dl class="panel">` com os 6 rótulos: Confirmados, Pendentes, Check-ins, Vagas disponíveis, Receita, Estornados |
| C-F07-02 | Compra vitrine (0001) + compra API (0004) e ler o painel imediatamente | Confirmados 0 ou 1 conforme gateway, Pendentes ≥ 1, Vagas disponíveis 0 |
| C-F07-03 | Após a confirmação/recusa: T2 recusado não conta | Pendentes 0 (após 45 s), Vagas 1 |
| C-F07-04 | Fluxo do passo 9: compra 0001 (T3); preço 150 e lotação 3; compra 0001 (T4) | Confirmados 3, Pendentes 0, Check-ins 0, Vagas 0, Receita R$ 350,00, Estornados 0 |
| C-F07-05 | Após check-in de C1 (F05, na `main`) | Check-ins 1 |
| C-F07-06 | Como B, `GET /organizer/events/E1` | 404 sem números |
| C-F07-07 | `node --test test/f07.test.js` | todos passam |
| C-F07-08 | (pós-merge, na `main`) evento cancelado com 1 confirmado e 1 pendente | Confirmados 0, Pendentes 0, Check-ins 0, Vagas 0, Receita R$ 0,00, Estornados 1 |
| C-F07-09 | (pós-merge, na `main`) 30 compras simultâneas pela API em E4 (lotação 5) e aguardar 10 s | Confirmados 5, Vagas 0 |

## Mapeamento critério → itens
| Critério | Itens |
|---|---|
| F07-AC01 | C-F07-01, C-F07-02, C-F07-03, C-F07-07 |
| F07-AC02 | C-F07-04 |
| CF-11 | C-F07-01, C-F07-06 |
| CF-12 | C-F07-02, C-F07-04, C-F07-09 |
| IX-02 | C-F07-08 |
| IX-03 | C-F07-05, C-F07-09 |
