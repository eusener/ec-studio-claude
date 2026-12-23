# studio-modal-keyboard Specification

## Purpose

Define como a pessoa usa o ec-studio só pelo teclado, num modelo modal no estilo vim: NORMAL no prompt, CODE no painel e INSERT num campo. Também define os atalhos do prompt e o mapa de teclas de cada aba.

## Requirements

### Requirement: Modos NORMAL, CODE e INSERT
O painel SHALL ter três modos:
- **NORMAL**: o teclado é do prompt, e as teclas soltas não chegam ao painel.
- **CODE**: o painel tem o foco, e as teclas do mapa agem nele. `esc` devolve o foco ao prompt (NORMAL).
- **INSERT**: um campo do painel tem o foco, e as teclas vão para o campo.

O modo vale igual na doca e no Workbench.

#### Scenario: Sair do CODE
- **WHEN** a pessoa tecla `esc` em CODE
- **THEN** o foco volta ao prompt, e a etiqueta `CODE` some da régua e da status line

### Requirement: Atalhos do prompt
Do prompt, os atalhos SHALL ser acordes `ctrl+x <dígito>`:
- `ctrl+x 0` abre o painel (se fechado ou recolhido) e entra no CODE;
- `ctrl+x 1` a `ctrl+x 6` vão às abas Arquivos, Diffs, Git, Specs, Projeto e Testes;
- `ctrl+x 7` abre ou fecha o Workbench.

O atalho de uma aba escondida troca a aba e continua em NORMAL. O de uma aba já à mostra entra no CODE. Os atalhos MUST NOT usar `alt+<dígito>`.

#### Scenario: Aba escondida
- **WHEN** o painel mostra a aba Arquivos e a pessoa tecla `ctrl+x 3` no prompt
- **THEN** o painel passa à aba Git e o foco continua no prompt

#### Scenario: Aba à mostra
- **WHEN** o painel mostra a aba Git e a pessoa tecla `ctrl+x 3`
- **THEN** o painel entra em CODE na aba Git

#### Scenario: Aba Testes pelo prompt
- **WHEN** o painel mostra a aba Arquivos e a pessoa tecla `ctrl+x 6` no prompt
- **THEN** o painel passa à aba Testes e o foco continua no prompt

#### Scenario: Workbench pelo prompt
- **WHEN** o Workbench está fechado e a pessoa tecla `ctrl+x 7` no prompt
- **THEN** o Workbench abre

### Requirement: Instalação dos atalhos
O `scripts/install-keybindings.sh` SHALL juntar ao `~/.claude/keybindings.json` os atalhos do ec-studio, sem apagar os que já existem e guardando um `.bak`. Quando uma dessas teclas já faz outra coisa, o script MUST avisar sem sobrescrever. A opção `--prune` tira os atalhos de `ec-ide` e `ec-spec`, antes de qualquer outra mudança. O `ctrl+x 6` ligado à ação que o Workbench usava antes desta versão é do próprio ec-studio: com `ctrl+x 7` livre, o script o troca pela ação da aba Testes e liga `ctrl+x 7` ao Workbench, dizendo o que mudou. Com `ctrl+x 7` ocupado, ele não mexe em nenhuma das duas teclas e avisa. Rodar o script de novo sobre um arquivo já migrado não muda nada nem grava `.bak`.

#### Scenario: Tecla ocupada
- **WHEN** `ctrl+x 6` já está ligado a outra ação no `keybindings.json`
- **THEN** o script avisa o conflito e não altera essa tecla

#### Scenario: Atalho antigo do Workbench
- **WHEN** o `keybindings.json` tem `ctrl+x 6` ligado à ação do Workbench das versões anteriores, e `ctrl+x 7` livre
- **THEN** o script liga `ctrl+x 6` à ação da aba Testes e `ctrl+x 7` à do Workbench, guarda o `.bak` e diz `ctrl+x 6 agora abre a aba Testes; o Workbench passou para ctrl+x 7`

#### Scenario: ctrl+x 7 do ec-spec
- **WHEN** `ctrl+x 6` é o atalho antigo do Workbench, `ctrl+x 7` ainda está ligado ao atalho antigo do `ec-spec`, e o script roda sem `--prune`
- **THEN** o script avisa o conflito em `ctrl+x 7`, sugere `--prune`, e não altera `ctrl+x 6` nem `ctrl+x 7`

#### Scenario: ctrl+x 7 do ec-spec com --prune
- **WHEN** a mesma situação, com `--prune`
- **THEN** o atalho do `ec-spec` sai, `ctrl+x 6` passa à aba Testes e `ctrl+x 7` ao Workbench

#### Scenario: ctrl+x 7 ocupado por outra coisa
- **WHEN** `ctrl+x 6` é o atalho antigo do Workbench e `ctrl+x 7` está ligado a uma ação que não é do ec-studio nem do `ec-spec`
- **THEN** o script não altera as duas teclas e diz `ctrl+x 7 está ocupado: o Workbench continua em ctrl+x 6 e a aba Testes fica sem atalho do prompt; libere ctrl+x 7 e rode de novo`

#### Scenario: ec-spec depois da migração
- **WHEN** `ctrl+x 6` já é da aba Testes, `ctrl+x 7` ainda é o atalho do `ec-spec`, e o script roda sem `--prune`
- **THEN** o script avisa o conflito em `ctrl+x 7`, sugere `--prune`, e não altera essa tecla

#### Scenario: Segunda execução
- **WHEN** o `keybindings.json` já tem `ctrl+x 6` na aba Testes e `ctrl+x 7` no Workbench
- **THEN** o script não muda o arquivo e não grava `.bak`

### Requirement: Teclas comuns em CODE
Em CODE, em todas as abas, SHALL valer:

| Tecla | Faz |
| --- | --- |
| `j` / `k` | desce / sobe o cursor, dando a volta nas pontas |
| `l` ou Enter | aciona a linha |
| `h` ou Backspace | volta um nível |
| `g` | alterna entre a primeira e a última linha |
| `1`–`5` | troca de aba |
| `[` / `]` | troca de sub-aba na aba Specs |
| `0` | ajuda |
| `-` | recolhe |
| `r` | atualiza |
| `.` | Workbench |

#### Scenario: Volta nas pontas
- **WHEN** o cursor está na última linha e a pessoa tecla `j`
- **THEN** o cursor vai para a primeira linha

### Requirement: Teclas das abas Arquivos e Diffs
Em CODE, nas abas Arquivos e Diffs, SHALL valer `f` filtro, `e` Helix e `y` ou `@` envia ao agente. Uma tecla que não age na aba atual MUST NOT fazer nada, ir ao prompt ou tirar o painel do CODE.

#### Scenario: Tecla sem efeito na aba
- **WHEN** a pessoa tecla `w` em CODE na aba Projeto
- **THEN** nada acontece, e o painel continua em CODE

### Requirement: Teclas de stage, commit e sincronização na aba Git
Em CODE, na aba Git, SHALL valer `a` stage de tudo, `u` unstage de tudo, `i` campo da mensagem, `m` gera a mensagem, `c` commit, `s` push, `t` fetch, `p` pull e `w` stash.

#### Scenario: Gerar mensagem
- **WHEN** a pessoa tecla `m` na aba Git com arquivos em stage
- **THEN** a mensagem gerada aparece no campo de commit

### Requirement: Teclas de branches, worktrees e operações na aba Git
Em CODE, na aba Git, SHALL valer `n` nova branch (ou nova worktree, com o cursor na seção Worktrees), `b` trocar branch, `v` merge/rebase, `d` deletar branch, `x` descartar, `o` continuar, `z` abortar ou remover, `e` Helix e `y`/`@` agente.

#### Scenario: Nova worktree
- **WHEN** a pessoa tecla `n` na aba Git com o cursor numa linha da seção Worktrees
- **THEN** abre o campo da nova worktree; com o cursor fora dela, `n` abre o campo do novo branch

### Requirement: Teclas da aba Specs
Em CODE, na aba Specs, SHALL valer `x` executar, `w` executar em worktree, `v` revisar, `y` validar, `z` arquivar, `b` branch da change, `n` nova change, `s` reconciliar, `f` filtro, `e` Helix e `i` editar. Na sub-aba Issues valem `n` change da issue, `o` abrir, `c` comentar, `x` fechar, `f` filtro e `l` change vinculada.

#### Scenario: n na sub-aba Issues
- **WHEN** a pessoa tecla `n` na sub-aba Issues com o cursor numa issue
- **THEN** a ação é criar a change a partir da issue, não abrir o campo de nova change

#### Scenario: w na aba Specs
- **WHEN** a pessoa tecla `w` com uma change selecionada em Changes ou Detalhe
- **THEN** a ação é executar a change em outra worktree

### Requirement: Confirmação de dois toques
As ações destrutivas ou que escrevem fora da máquina SHALL exigir um segundo toque da mesma tecla. O primeiro troca o rótulo para `<ação>? <tecla> de novo`. Qualquer outra tecla, ou 5 segundos sem toque, cancela. A lista das ações está nos cenários e nas specs de cada aba.

#### Scenario: Ações com dois toques
- **WHEN** a pessoa aciona descartar (`x`), abortar, remover worktree ou arquivar (`z`), deletar branch (`d`), executar com dependência pendente (`x`), executar em worktree com dependência pendente ou worktree já existente (`w`), publicar comentário (`c`), fechar issue (`x`), criar change de issue vinculada (`n`), ou merge, `nosso` e `deles` pelo cursor (`l`)
- **THEN** o primeiro toque só troca o rótulo, e só o segundo executa

#### Scenario: Confirmação cancelada
- **WHEN** a pessoa tecla `d` numa branch e depois `j`
- **THEN** a branch não é deletada, e o rótulo volta ao normal

### Requirement: Campos de texto em INSERT
Num campo de texto, as teclas SHALL ir para o campo, e nenhuma tecla do mapa MUST agir. Os campos são: mensagem de commit, nova branch, renomear branch, nova worktree, nova change, filtro, edição rápida e comentário de issue. Enter confirma e volta ao CODE. `esc` vai ao prompt sem perder o texto.

#### Scenario: Letra no campo
- **WHEN** a pessoa digita `z` no campo da mensagem de commit
- **THEN** o `z` entra no texto, e nada é abortado

### Requirement: Ajuda
A tecla `0` em CODE SHALL abrir, no lugar da aba, a lista agrupada de todas as teclas: comuns, da aba e sub-aba atuais, e de entrada pelo prompt. `0` de novo ou `esc` fecha a ajuda e volta ao estado anterior.

#### Scenario: Ajuda na sub-aba Issues
- **WHEN** a pessoa tecla `0` na sub-aba Issues
- **THEN** a ajuda lista as teclas comuns, as da sub-aba Issues e os atalhos `ctrl+x`

### Requirement: Modo visível
A régua SHALL mostrar `CODE` ou `INSERT` conforme o modo, e nada em NORMAL. A status line SHALL mostrar `CODE · ec-studio` ou `INSERT · ec-studio`, e nada em NORMAL. O modo também é gravado no arquivo de modo da sessão, para outros mods lerem.

#### Scenario: INSERT na status line
- **WHEN** a pessoa entra no campo de filtro
- **THEN** a status line mostra `INSERT · ec-studio`

### Requirement: Teclas da aba Testes
Em CODE, na aba Testes, SHALL valer `t` roda todos os testes, `a` roda os do arquivo do cursor, `x` roda só os que falharam na última execução, `c` roda todos com cobertura, `f` filtro, `e` Helix no arquivo do cursor, e `y` (ou `@`) envia ao agente a falha do cursor. Na sub-aba Specs, `n` põe no prompt o pedido dos testes que faltam na linha do cursor. `r` relê o histórico. `[` e `]` trocam a sub-aba, como nas abas Specs e Projeto. Em qualquer aba, a tecla `6` leva à aba Testes. Nenhuma dessas teclas pede dois toques, porque nenhuma apaga nada. A exceção é a primeira execução de um `qualidade/config.json` que o painel não gravou (spec `test-management`).

#### Scenario: t na aba Testes
- **WHEN** a pessoa tecla `t` em CODE na aba Testes, sem nenhuma execução em andamento
- **THEN** a suíte do projeto começa a rodar, sem pedir confirmação

#### Scenario: Tecla 6 no CODE
- **WHEN** a pessoa está em CODE na aba Git e tecla `6`
- **THEN** o painel passa à aba Testes e continua em CODE

#### Scenario: Teclas na ajuda
- **WHEN** a pessoa abre a ajuda (`0`) na aba Testes
- **THEN** a ajuda lista `t`, `a`, `x`, `c`, `n`, `f`, `e` e `y` como teclas da aba, e `l`, `r`, `[`, `]` e `6` nas teclas comuns, com as palavras da tabela de teclas

#### Scenario: n fora da sub-aba Specs
- **WHEN** a pessoa tecla `n` na sub-aba Execução, Cobertura ou Lentos
- **THEN** nada vai ao prompt, e a legenda dessas sub-abas não mostra `n`
