# Protocolo de avaliação independente

1. O implementador termina a feature, roda `npm run gates` e commita.
2. O orquestrador abre um **agente avaliador novo** (subagente de contexto vazio, sem acesso à conversa do implementador). O avaliador recebe só: o caminho do repositório, o ID da feature, o commit a avaliar e este protocolo.
3. O avaliador lê `AGENTS.md`, `docs/prd.md` e `docs/features/<F>/contract.md`, sobe o produto (`npm run dev` com `DATA_DIR` temporário, ou `npm run up`) e exercita **cada item** do contrato por comando (curl, `node --test`, `sqlite`), sem ler/alterar o código para "fazer passar".
4. O avaliador escreve um relatório **novo** `docs/features/<F>/reports/eval-<AAAAMMDD-HHMM>.md` com: data/hora, commit avaliado, ferramenta e modelo, ambiente, tabela item → veredito (APROVADO/REPROVADO) → evidência (saída de comando, resposta HTTP), e veredito final.
5. O relatório é commitado em commit próprio e **nunca** é editado. Reprovação ⇒ correção pelo implementador ⇒ nova avaliação ⇒ novo relatório.
6. `project-state.json` aponta para o relatório mais recente.
