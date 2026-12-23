# Design

## Context

- `actionsOf` e `changeKeys` (`hooks/spec/tab.tsx`) desenham os botões e as teclas de Changes e Detalhe. `askClaude` só fala com a sessão atual.
- `addWorktree` (`hooks/git.ts`) já cria `<principal>-<branch com hífens>`, no branch existente ou num novo a partir do HEAD.
- `openHelix` (`hooks/helix.ts`) já escolhe entre herdr (`HERDR_PANE_ID`) e `xdg-terminal-exec`.
- `$.process.spawn` mata o filho quando o módulo descarrega. Isso serve ao Helix, não a uma sessão que deve durar mais que a atual.
- `openspec status --change <nome> --json` sai com código diferente de zero quando a change não existe.

## Goals / Non-Goals

**Goals:** reutilizar `addWorktree`; poder repetir a ação depois de uma falha no meio; nunca sobrescrever progresso da worktree.

**Non-Goals:** refatorar o `openHelix`; vigiar a sessão aberta; instalar dependências do projeto na worktree.

## Decisions

### D1. Módulo `hooks/spec/worktree.ts`
Concentra o fluxo e `launchClaude`. `tab.tsx` só confirma e chama. Ordem:

1. Recusar pasta sem git e nome de change fora de `^[A-Za-z0-9][A-Za-z0-9._-]*$`.
2. Ler `git worktree list --porcelain` na hora (o estado do painel pode estar velho) e achar a worktree de `feat/<change>`. Se for a principal ou a atual, avisar e parar. Se a pasta não existe, sugerir `git worktree prune` e parar.
3. Pedir dois toques se houver dependência pendente ou worktree existente. Um só par cobre os dois motivos, e o aviso cita ambos. Na worktree existente, o aviso diz que pode haver uma sessão nela e, por `diff -rq`, se os artefatos diferem.
4. Conferir a origem (D2), o `claude` e o lugar da sessão (D4), antes de criar qualquer coisa.
5. Criar a worktree, se faltar. Uma falha do git vira aviso e encerra.
6. Levar os artefatos (D2) e conferir com `openspec status` na pasta da sessão. Se ela não existe no branch, o comando falha e o fluxo para com aviso.
7. Abrir a sessão (D4) e avisar: caminho da worktree e se os artefatos foram copiados ou mantidos.

Os passos 4 a 7 rodam em `busy`, que relê o git no fim. Uma trava em memória por change ignora novos acionamentos só enquanto esses passos rodam. Depois, a worktree existe e vale a regra dos dois toques. Não há detecção de sessão viva na worktree: nenhuma fonte confiável cobre herdr, janela e sessões abertas à mão. A chave armada é `apply-tree:<change>`.

### D2. Cópia dos artefatos
`Added` ganha `isNewBranch` no caso `done`. A origem é `SpecChange.root`, que é a pasta da change (`openspec/changes/<change>`), não a raiz do OpenSpec. O caminho relativo vem de `git rev-parse --show-toplevel --show-prefix` rodado na própria pasta: resolve symlinks e vale para uma sessão que já está numa worktree secundária. Se o `toplevel` não é a raiz da sessão (store, submódulo), a change conta como fora do repositório. Se a pasta de origem não existe, o fluxo para antes de criar a worktree.

| Situação | Ação |
|---|---|
| Branch criado agora, ou marca de preparo presente | substitui a pasta da change na worktree pela local, para levar edições e remoções |
| Branch ou worktree já existia, sem a pasta | copia |
| Branch já existia, worktree criada agora, pasta igual à local | não toca |
| Branch já existia, worktree criada agora, pasta diferente da local | não toca, avisa e para |
| Worktree já existia, com a pasta | não toca |
| Change fora do repositório | não copia; a conferência do passo 6 decide |

**Marca de preparo.** O arquivo `<git-common-dir>/ec-studio/preparo-<change>` diz que uma cópia começou e não terminou. Ele nasce em dois momentos: antes do `git worktree add`, só quando o branch não existe; e antes de copiar para uma worktree sem a pasta. Some quando a cópia termina ou quando o `worktree add` falha. Nas linhas "não toca" ele nunca é gravado: se o fluxo cai depois de criar a worktree de um branch antigo, o próximo `w` a encontra como worktree existente e preserva a pasta, ou copia se ela falta. A marca só nasce onde não havia artefatos do branch a preservar, então não contradiz a regra do branch antigo.

**Substituir nunca apaga.** A pasta que está na worktree é movida (`mv`) para `<git-common-dir>/ec-studio/anterior-<change>-<data e hora>`, e a local é copiada com `mkdir -p` e `cp -R`, com argv e sem shell. Isso cobre quem abriu uma sessão à mão na worktree depois de uma falha: o que ela marcou fica no backup, e o aviso final mostra o caminho. Num branch recém-criado neste mesmo acionamento, a pasta é a do commit, e o backup é apagado quando a cópia termina. O `mv` só roda se o prefixo termina no nome da change e se a worktree não é a principal nem a atual.

**Comparação.** `diff -rq <origem> <destino>`: 0 é igual, 1 é diferente, outro código é "não consegui comparar". Na worktree existente, o aviso dos dois toques diz `diferem dos locais` com 1, `não consegui comparar` com erro, e `serão copiados` se a pasta falta ou há marca. Na worktree criada agora para um branch antigo, erro conta como diferente. Com a change fora do repositório, não há comparação.

Alternativa descartada: commitar antes. A pessoa escolheu copiar.

### D3. Pasta da sessão e pedido
A sessão abre na pasta da worktree equivalente a `spec.root` (um OpenSpec em subpasta continua em subpasta). O caminho relativo é calculado como em D2. Com `spec.root` fora do repositório, abre na raiz da worktree.

`applyInTreeAsk(name)` é o `applyAsk` seguido de: "Você está na worktree desta change. Ao concluir as tarefas, pare para revisão: não faça commit, push, PR nem merge."

O pedido vai como argumento posicional: `claude '<pedido>'`. Nenhuma flag de permissão é passada.

### D4. Como a sessão abre
- **herdr:** `herdr pane split <HERDR_PANE_ID> --direction right --cwd <pasta> --no-focus`, lê o `pane_id` e roda `herdr pane run <id> "claude <pedido com shellQuote>"`. Sem zoom e sem `; exit`: o shell fica no painel depois da sessão, com qualquer erro do `claude` visível. Sem `pane_id` legível (a mesma expressão do `openHelix`, `"pane_id":"…"`), avisa e para. Se o `run` falhar, fecha o painel.
- **Sem herdr:** `sh -c 'exec setsid -f "$@" >/dev/null 2>&1' sh env -u CLAUDECODE -u CLAUDE_CODE_CHILD_SESSION -u CLAUDE_CODE_SESSION_ID -u CLAUDE_CODE_ENTRYPOINT xdg-terminal-exec --dir=<pasta> claude <pedido>`, por `run` com `cwd` na pasta. O `setsid` solta a janela da sessão atual; a saída redirecionada evita que o `run` espere por ela; o `env -u` impede que a sessão nova se veja como filha. O script do `sh` é fixo, e os valores entram só como argumentos.
- **Conferência prévia:** `claude --version` sempre. Com `HERDR_PANE_ID`, `herdr pane get <id>`; se falhar, usa o terminal padrão. No terminal padrão, `setsid --version` e `xdg-terminal-exec --print-cmd --dir=<raiz> claude`, que só monta o comando e falha se não há terminal ou opção `--dir`.
- **Sistemas:** fora do herdr, só Linux com `xdg-terminal-exec` que aceite `--dir` e `--print-cmd`, e o `setsid` do util-linux. Nos outros, o aviso diz o que falta, e nada é criado.

Conferido nesta máquina em 2026-12-23, sem abrir janela: `xdg-terminal-exec --print-cmd --dir=…` monta o comando com o pedido num argumento só, com aspas e espaços; o `sh` com `setsid -f` devolve na hora; `herdr pane split` aceita `--cwd` e `--no-focus`; `openspec status` acha a change numa worktree sem `openspec/config.yaml`. A abertura real fica para a tarefa 4.2.

Alternativa descartada: `claude --worktree`, que cria em `.claude/worktrees/`, fora da convenção da aba Git, e não leva artefatos sem commit.

### D5. Botão
`act-apply-tree`, com `ICON.trees`, em `TONE.ok` sem fundo: `executar` continua a ação principal. A linha já quebra (`flexWrap`) no painel de 46 colunas. Na legenda, a tecla `apply-tree` usa `w`.

## Risks / Trade-offs

- [Cópia sem commit na pasta atual faz o git recusar o merge por arquivos não rastreados] → o README manda remover ou commitar a cópia local antes do merge.
- [Fora do herdr, uma falha depois do `setsid` não volta ao painel] → a conferência prévia cobre as ausências, e o aviso diz "sessão pedida", com o caminho, em vez de afirmar que ela está rodando.
- [Skills do projeto, `.env` ou specs sem commit não vão junto] → o README lista o que não é levado; a sessão nova avisa se não achar a skill.
- [Confiança na pasta ou dependências ausentes param a sessão nova] → ela está visível para a pessoa responder; o README avisa.
- [`xdg-terminal-exec` não existe no macOS] → o aviso diz o que falta, como já ocorre com o Helix.
- [Changes de que esta depende, sem commit, não vão junto] → a dependência pendente já pede dois toques.
