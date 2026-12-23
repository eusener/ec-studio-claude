# Tasks

## 1. Worktree e artefatos

- [x] 1.1 `addWorktree` (`hooks/git.ts`) devolve `isNewBranch` no caso `done`. Atualizar os testes de `tests/git.test.ts` para branch novo e existente; `claude plugin test` passa em `mods/ec-studio`.
- [x] 1.2 Criar `hooks/spec/worktree.ts` com a busca da worktree da change, as recusas e a criação (D1, passos 1, 2 e 5). Testes em `tests/spec.test.tsx`, cada um conferindo o aviso e que nada mais rodou: pasta sem git, branch aberto na atual, branch aberto na principal, pasta apagada (`git worktree prune`), nome de change inválido, `git worktree add` recusado. Num repositório git real, `feat/<change>` aponta para o HEAD do branch atual, e branch e arquivos da pasta atual não mudam.
- [x] 1.3 Levar os artefatos, com a marca de preparo, e conferir com `openspec status` (D2). Testes: cada linha da tabela; origem ausente; prefixo inesperado não chega ao `mv`; `cp` que falha deixa a marca, e o `w` seguinte guarda a pasta anterior e recopia; branch antigo nunca grava a marca quando tem a pasta; `diff` com 0, 1 e erro; `worktree add` que falha tira a marca; change não encontrada não abre sessão; sessão atual numa worktree secundária.

## 2. Sessão nova

- [x] 2.1 `applyInTreeAsk` em `hooks/spec/actions.ts` (D3). Teste do texto: skill, change e a ordem de não fazer commit, push, PR nem merge.
- [x] 2.2 `launchClaude` com a conferência prévia, o herdr e o terminal padrão (D4). Testes: argv nos dois caminhos; OpenSpec em subpasta; `shellQuote` do pedido com aspas no herdr; `claude` ausente, `setsid` ausente e `xdg-terminal-exec` ausente ou sem `--dir` (nenhuma worktree criada); `HERDR_PANE_ID` com herdr que não responde usa o terminal; falha do `split`, `split` sem `pane_id` e falha do `run` avisam com o caminho, e o `w` seguinte reaproveita a worktree.

## 3. Botão, tecla e documentação

- [x] 3.1 Botão `act-apply-tree` e tecla `w` em `hooks/spec/tab.tsx`, com os dois toques e a trava (D1, D5), e a linha em `TAB_KEYS.spec` de `hooks/tabs.ts`. Testes: ordem do botão em Changes e Detalhe; um toque sem pendência; dois com dependência, com worktree existente e com os dois motivos no mesmo aviso; aviso de artefatos iguais, diferentes, sem comparação e a copiar; um segundo acionamento durante a preparação não abre outra sessão; aviso final com "sessão pedida", o caminho e com "copiados" ou "mantidos"; a sessão atual não recebe pedido (`w.submitted`, os prompts enviados no mundo de teste, fica vazio).
- [x] 3.2 `README.md` do mod: `w` na Aba Specs e na tabela Specs do Teclado, o que é copiado, os dois toques, a confiança na pasta, o que não vai junto (outras changes, skills e specs sem commit, `.env`, dependências instaladas), os sistemas suportados fora do herdr, e o que fazer com a cópia local antes do merge. `node scripts/check-docs.mts` passa.

## 4. Integração

- [x] 4.1 `claude plugin validate mods/ec-studio`, `claude plugin test mods/ec-studio`, `node scripts/check-docs.mts` e `openspec validate run-change-in-worktree` passam.
- [x] 4.2 Prova real, por quem implementa, com o mod carregado, `claude` autenticado e sessão gráfica. Preparar um repositório git temporário com um commit, `openspec init` e uma change pequena sem commit, com a skill `openspec-apply-change` disponível. Teclar `w` dentro do herdr e, com outra change, fora dele. Conferir: a sessão abre na worktree e carrega a skill para a change certa; branch e `git status` da origem iguais antes e depois; fora do herdr, a janela continua aberta depois de encerrar a sessão original. Se faltar um dos ambientes, deixar a tarefa aberta e dizer qual parte não foi provada. Remover o repositório de teste no fim.
