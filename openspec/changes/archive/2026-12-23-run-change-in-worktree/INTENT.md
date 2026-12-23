---
change: run-change-in-worktree
created: 2026-12-23
depends_on: []
issues: []
alerts: []
---

# Intent: executar a change em outra worktree

## Pedido original

> atualize o plugin: ao lado do botao executar, adicione um outro botao com a opção de executar em outra worktree , implemente esse fluxo [Image #1], me entreviste para clarificar

A imagem mostra a sub-aba Changes da aba Specs, com a linha de ações `executar`, `revisar`, `validar` e `arquivar`.

Respostas da entrevista (2026-12-23):

- **Quem executa:** uma nova sessão do Claude Code no terminal, já na worktree. Painel ao lado no herdr, ou janela nova do terminal. A sessão atual fica livre.
- **Artefatos sem commit:** copiar só a pasta da change para a worktree, sem criar commit. O original continua na pasta atual.
- **Base do branch novo:** o último commit do branch atual, como a tecla `b`.
- **Ao terminar:** parar para revisão. As mudanças ficam na worktree, sem commit.

## Problema

`executar` implementa a change na pasta e na sessão atuais: ocupa a conversa e mistura as mudanças com o que já está em andamento. Para isolar, a pessoa precisa criar a worktree, levar os artefatos, abrir outra sessão e pedir a skill à mão.

## Objetivo

Com um botão ao lado de `executar`, a change escolhida passa a ser implementada numa worktree própria, por outra sessão, enquanto a atual continua livre.

## Fora de escopo

- Commit, push, PR, merge ou remoção da worktree pelo fluxo.
- Acompanhar no painel atual o progresso da sessão da outra worktree.
- Levar outras mudanças locais, outras changes ou arquivos ignorados (`.env`, dependências instaladas).
- Mudar o comportamento de `executar`.

## Critérios de sucesso

- O botão aparece logo depois de `executar`, em Changes e em Detalhe, e tem tecla própria.
- Um acionamento deixa uma sessão nova implementando a change na worktree do branch `feat/<change>`.
- Uma change nunca commitada também funciona.
- A pasta atual fica como estava: mesmo branch, mesmos arquivos.
- Se a preparação ou a abertura falhar, um aviso diz o que foi, nada do trabalho existente se perde e um novo acionamento retoma. O que acontece depois que a janela do terminal foi pedida aparece nela, não no painel.

## Premissas e restrições

- A tecla é `w`, livre na aba Specs.
- A worktree segue a convenção da aba Git: `<repositório>-feat-<change>`, ao lado da principal.
- Se a worktree da change já existe, ela é reaproveitada, com dois toques para não abrir duas sessões sem querer.
- Um branch da change que já existia manda sobre a cópia local: o fluxo avisa se os artefatos diferem e não os sobrescreve.
- A sessão nova usa as permissões normais do Claude Code. Ela pode pedir confiança na pasta antes de começar.
- A cópia sem commit na pasta atual pode impedir o merge depois. A pessoa aceitou essa troca, e o README a explica.
