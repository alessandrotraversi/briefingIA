# F01 — Fundação: contrato

## Pré-requisitos
- Docker, Git, Node.js ≥ 22.13. Porta 3000 livre.
- Para itens de produto sem Docker: `DATA_DIR=$(mktemp -d) PORT=3000 node src/server.js` (mesmo código do container).
- `$WEB=http://localhost:3000`.

## Itens verificáveis
| ID | Verificação | Esperado |
|---|---|---|
| C-F01-01 | Clone limpo → `npm run up` → `curl -s $WEB/health` | `{"ok":true}`; login das contas da seed funciona sem outro passo |
| C-F01-02 | `npm run down` → `curl $WEB/health`; `docker ps --filter label=com.docker.compose.project=catraca` | conexão recusada; nenhum container listado |
| C-F01-03 | `npm run up` de novo (seed roda outra vez) | sobe sem erro; contas continuam únicas |
| C-F01-04 | `npm run gates` | exit 0; saída mostra `node --test` com testes passando |
| C-F01-05 | `POST /signup` (name,email,password) → `GET /` com o cookie | 302 e o layout mostra o nome do usuário; `POST /signup` repetido com mesmo e-mail ⇒ 422 com "E-mail já cadastrado" |
| C-F01-06 | `POST /login` com credenciais do README (A, B, participante) | 302 com `Set-Cookie: sid=` ; senha errada ⇒ 401 "E-mail ou senha inválidos" |
| C-F01-07 | `POST /logout` → `GET /my-tickets` | 302 para `/login` |
| C-F01-08 | `GET /organizer` deslogado; `GET /organizer` como participante | 302 `/login`; 403 sem nenhum nome de evento |
| C-F01-09 | `grep -ri "api_key\|secret" compose.yaml` e compra com cartão 0001 após subir | nenhuma chave de pagamento exigida; gateway simulado ativo (`/health` informa `"gateway":"simulated"`) |
| C-F01-10 | `node --test test/f01.test.js` | todos passam |

## Mapeamento critério → itens
| Critério | Itens |
|---|---|
| F01-AC01 | C-F01-01 |
| F01-AC02 | C-F01-02, C-F01-03 |
| F01-AC03 | C-F01-04 |
| F01-AC04 | C-F01-05, C-F01-07, C-F01-10 |
| F01-AC05 | C-F01-06, C-F01-03 |
| F01-AC06 | C-F01-08 |
| F01-AC07 | C-F01-09 |
