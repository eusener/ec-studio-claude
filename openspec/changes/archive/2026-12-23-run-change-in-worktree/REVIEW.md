---
change: run-change-in-worktree
---

# Revisão elephant-goldfish

## Rodada 1 · 2026-12-23

- [x] **[bloqueante]** (design.md D2) O que acontece se a cópia falha ou é interrompida, já que no próximo `w` o branch não é mais "novo"?
  - Elephant: a regra antiga aceitaria a pasta parcial ou a versão commitada antiga. Agora uma marca de preparo no git dir comum faz o próximo `w` recopiar tudo. Artefatos atualizados: `design.md` (D2), spec `openspec-panel` (cenário "Cópia interrompida"), `tasks.md` (1.3).
- [x] **[bloqueante]** (design.md D2) Apagar a pasta e copiar a local é seguro quando a origem não existe ou está velha?
  - Elephant: a origem é conferida antes de criar a worktree, e sem ela o fluxo para. Artefatos atualizados: `design.md` (D1 passo 4, D2), spec (requisito "Artefatos conferidos antes da sessão"), `tasks.md` (1.3).
- [x] **[bloqueante]** (tasks.md 4.2) Os comandos do D4 foram validados, e o que a prova real exige?
  - Elephant: a montagem do comando do terminal, o `setsid`, as opções do herdr e o `openspec status` foram conferidos sem abrir janela. A abertura real fica na 4.2, agora com preparo, responsável e regra para ambiente ausente. Artefatos atualizados: `design.md` (D4), `tasks.md` (4.2).
- [x] **[importante]** (design.md D2) Se o branch já existe e a cópia local foi editada, a sessão implementa a versão antiga?
  - Elephant: não sem aviso. Com worktree nova, o fluxo avisa e para; com worktree existente, o aviso dos dois toques diz que os artefatos diferem. O branch nunca é sobrescrito, porque pode ter progresso. Artefatos atualizados: `INTENT.md` (premissas), `proposal.md`, `design.md` (D1, D2), spec.
- [x] **[importante]** (specs) O que verifica a base do branch novo e que a pasta atual não muda?
  - Elephant: cenário "Base do branch novo" e teste em repositório git real. Artefatos atualizados: spec, `tasks.md` (1.2, 4.2).
- [x] **[importante]** (design.md D4) Fora do herdr, o que a pessoa vê se algo falhar depois do `setsid`?
  - Elephant: a falha aparece na janela, não no painel. A spec prometia demais: agora o aviso obrigatório cobre a preparação e o comando de abertura, e o texto de sucesso diz "sessão pedida". Artefatos atualizados: `INTENT.md` (critérios), spec, `design.md` (Risks).
- [x] **[importante]** (design.md D2) O que é `SpecChange.root`, e como o caminho do `rm` é calculado com symlink, worktree secundária ou submódulo?
  - Elephant: é a pasta da change. O caminho vem de `git rev-parse --show-toplevel --show-prefix`, e o `rm` só roda com o prefixo terminando no nome da change e fora da worktree principal e da atual. O nome da change é validado. Artefatos atualizados: `design.md` (D1, D2), `tasks.md` (1.2, 1.3).
- [x] **[importante]** (design.md D1) Como se sabe que já há uma sessão na worktree, e até quando vale a trava?
  - Elephant: não há fonte confiável, então o aviso diz que pode haver uma sessão, e os dois toques são a proteção. A trava vale só durante a preparação. Artefatos atualizados: `design.md` (D1), spec, `tasks.md` (3.1).
- [x] **[importante]** (design.md D4) E se o `split` não der `pane_id`, ou o herdr não responder?
  - Elephant: sem `pane_id`, avisa e para; herdr sem resposta usa o terminal padrão. Artefatos atualizados: `design.md` (D4), `tasks.md` (2.2).
- [x] **[importante]** (design.md D4) O pedido resiste ao escape, e a skill existe na worktree?
  - Elephant: o pedido segue como um argumento só (conferido) ou com `shellQuote` no herdr. Uma skill de projeto sem commit não vai junto; o README avisa. Artefatos atualizados: `design.md` (D4, Risks), `tasks.md` (3.2).
- [x] **[importante]** (design.md) Em quais sistemas o caminho fora do herdr funciona?
  - Elephant: Linux com `xdg-terminal-exec` e util-linux. Nos outros, aviso e nada criado. Artefatos atualizados: `design.md` (D4), `tasks.md` (3.2).
- [x] **[importante]** (specs) O cenário "OpenSpec fora do git" mistura store externo e `openspec/` sem commit?
  - Elephant: misturava. Foi dividido em "Change fora do repositório" e "Change não encontrada na worktree". Com `openspec/` inteiro sem commit a cópia basta (conferido). Artefato atualizado: spec.
- [x] **[importante]** (tasks.md) Quais testes cobrem os avisos, a falha do `git worktree add`, o reaproveitamento e a sessão atual intocada?
  - Elephant: agora nomeados. Artefatos atualizados: `tasks.md` (1.2, 1.3, 2.2, 3.1), spec (cenário "Git recusa a worktree").
- [x] **[menor]** (specs) O branch aberto na worktree principal tem cenário?
  - Elephant: agora tem. Artefatos atualizados: spec, `tasks.md` (1.2).
- [x] **[menor]** (specs) Com store externo, a sessão usa os artefatos originais?
  - Elephant: sim, eles são compartilhados por definição do store. Artefato atualizado: spec.
- [x] **[menor]** (design.md D3) E se a subpasta do OpenSpec não existe num branch antigo?
  - Elephant: a conferência falha e nenhuma sessão abre. Artefato atualizado: `design.md` (D1 passo 6).
- [x] **[menor]** (tasks.md 3.2) O README avisa o que não é levado?
  - Elephant: agora sim. Artefato atualizado: `tasks.md` (3.2).

## Rodada 2 · 2026-12-23

- [x] **[importante]** (design.md D2) A marca de preparo pode sobrescrever progresso de uma sessão aberta à mão depois da falha?
  - Elephant: podia. Agora a pasta anterior é movida para um backup, nunca apagada, e o aviso mostra onde. Artefatos atualizados: `design.md` (D2), spec (cenário "Cópia interrompida"), `tasks.md` (1.3).
- [x] **[importante]** (design.md D2) Quando exatamente a marca nasce, e o que ocorre com um branch antigo se o fluxo cai no meio?
  - Elephant: só antes de criar um branch novo ou de copiar para uma worktree sem a pasta. Com branch antigo que tem a pasta, ela nunca é gravada, e a pasta é preservada. Artefatos atualizados: `design.md` (D2), `tasks.md` (1.3).
- [x] **[importante]** (design.md D1) O aviso de artefatos diferentes tem comportamento e teste, inclusive com erro no `diff`?
  - Elephant: agora tem os quatro textos definidos e testados. Artefatos atualizados: `design.md` (D2), `tasks.md` (1.3, 3.1).
- [x] **[importante]** (specs) A origem ausente tem cenário?
  - Elephant: agora tem, e nenhuma worktree é criada. Num store externo a regra é a mesma: a origem é a pasta da change no store. Artefato atualizado: spec.
- [x] **[importante]** (design.md D4) Como detectar um `xdg-terminal-exec` sem `--dir`, e onde estão os testes?
  - Elephant: a conferência usa `--print-cmd --dir=…`, que falha nesse caso sem abrir janela. Artefatos atualizados: `design.md` (D4), spec, `tasks.md` (2.2).
- [x] **[menor]** (specs) O texto "sessão pedida" é exigido em algum lugar?
  - Elephant: agora no cenário "Primeira execução" e na tarefa 3.1.
- [x] **[menor]** (proposal.md) A marca contradiz a regra de que o branch antigo manda?
  - Elephant: não. Ela só nasce onde o branch não tinha artefatos. Artefato atualizado: `design.md` (D2).
