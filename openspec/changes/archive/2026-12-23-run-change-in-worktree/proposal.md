# Proposal

## Why

`executar` ocupa a sessão atual e mistura a implementação com o trabalho em andamento na pasta. Isolar uma change numa worktree hoje exige vários passos manuais, e uma change ainda sem commit nem chega à worktree nova.

## What Changes

- Botão `executar em worktree` (`w`) logo depois de `executar`, em Changes e em Detalhe.
- A ação cria, ou reaproveita, a worktree do branch `feat/<change>`. Um branch novo sai do último commit do branch atual.
- A pasta da change é copiada para a worktree quando ela não a tem, quando o branch acabou de ser criado ou quando uma cópia anterior ficou incompleta. Se um branch antigo traz artefatos diferentes, a ação avisa e não os sobrescreve. Nenhum commit é feito.
- Uma nova sessão do Claude Code abre na worktree, num painel do herdr ou numa janela do terminal, já com o pedido da skill `openspec-apply-change`. O pedido manda parar para revisão, sem commit, push nem merge.
- Dois toques quando há dependência pendente ou quando a worktree já existe.
- README e ajuda de teclas atualizados.

## Capabilities

### New Capabilities

Nenhuma.

### Modified Capabilities

- `openspec-panel`: nova ação de executar a change em outra worktree.
- `studio-modal-keyboard`: tecla `w` na aba Specs e os casos dela que pedem dois toques.

## Impact

- `mods/ec-studio/hooks/spec/` (ação, botão e tecla), `hooks/git.ts` (`addWorktree` passa a dizer se criou o branch), `hooks/tabs.ts` e um módulo novo que abre a sessão.
- Testes em `mods/ec-studio/tests/` e `mods/ec-studio/README.md`.
- Usa `claude`, `git`, `openspec` e `cp`, mais `herdr` ou `xdg-terminal-exec` com `setsid`. Nenhum pacote novo.
