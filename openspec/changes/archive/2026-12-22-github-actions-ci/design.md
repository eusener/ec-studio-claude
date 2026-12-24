## Context

O `scripts/release.sh` roda quatro conferências antes de subir a versão: `claude plugin validate`, `claude plugin test`, `node scripts/check-docs.mts` e `scripts/test-scripts.sh`. No macOS local, os testes do mod levaram 57 s, e os dos scripts, 25 s.

Conferido no macOS, com `HOME` vazio e ambiente limpo: `validate` e `test` funcionam sem login. O instalador oficial (`https://claude.ai/install.sh`) aceita uma versão exata como argumento.

`scripts/test-scripts.sh` procura nas fixtures o nome do usuário da máquina. Nos runners do GitHub esse usuário é `runner`, e a palavra aparece em 17 arquivos de fixture de CI. A checagem falharia sempre.

As 32 falhas de `scripts/test-scripts.sh` no macOS 27.2.1 (bash 3.2.57) têm cinco causas:

| Causa | Onde |
| --- | --- |
| `case … in x) …` dentro de `$( )`, que o bash 3.2 não lê (erro de sintaxe) | `forge-release.sh:97`; o mesmo padrão no aviso de `tea login add` |
| `${x,,}`, que só existe no bash 4 | `where()` em `forge-release.sh` |
| `"${vars[@]}"` vazio com `set -u` | `frel()` em `test-scripts.sh:231` |
| `wc` do BSD alinha o número com espaços | `baks()`, o teste do 0 byte e o de `add -- .` em `test-scripts.sh` |
| `/var` é um link para `/private/var` | classe `Raiz` em `test_manual.py` |

Numa cópia do repositório com esses pontos corrigidos, o script terminou com `✔ scripts ok`.

## Goals / Non-Goals

**Goals:**
- Um comando reproduz o CI numa máquina local.

**Non-Goals:**
- Cache, publicação ou relatório de cobertura.
- Rodar o mod dentro de uma sessão real.
- Trocar os scripts bash por outra linguagem.

## Decisions

**D1. `scripts/check.sh` guarda a lista das conferências.** O `release.sh` e o workflow o chamam. Sem argumento, roda todas e para na primeira falha, como hoje. O release mantém a ordem: conferir, e só depois mexer na versão.

**D2. Uma matriz com `ubuntu-latest` e `macos-latest`, com `fail-fast: false`.** O macOS usa o `/bin/bash` 3.2 do sistema, que é o que os scripts precisam suportar (D8). Por isso o workflow chama `/bin/bash scripts/check.sh`, sem depender do bash que o runner tenha a mais.

**D3. A versão do Claude Code fica em `.github/claude-code-version`.** É uma linha só, começando em `2.1.355`, a versão em que esta proposta foi conferida. O passo de instalação a passa ao instalador oficial. Com a mais recente, um pull request poderia quebrar sem ter culpa. Alternativa: o pacote do npm, que acrescentaria um segundo caminho de instalação.

**D4. Node 24 pelo `actions/setup-node`.** O `check-docs.mts` depende de o Node tirar os tipos sozinho. As actions são só as oficiais do GitHub, fixadas na versão maior (`actions/checkout@v7`, `actions/setup-node@v7`).

**D5. Permissões mínimas.** `permissions: contents: read`, `persist-credentials: false` no checkout e o evento `pull_request`, nunca `pull_request_target`, para o código de um fork não rodar com acesso ao repositório.

**D6. No CI, a checagem de dados pessoais ignora o usuário e o nome da máquina.** Com `GITHUB_ACTIONS=true`, ela procura só `/home/`. Na máquina de quem grava as fixtures, onde ela importa, nada muda. Alternativa: comparar a palavra inteira, que não resolve, porque `runner` aparece inteira nas fixtures.

**D7. `concurrency` por pull request, com `cancel-in-progress`.** No `main`, cada push termina a sua execução. O limite é de 15 minutos por job.

**D8. Bash 3.2 em vez de exigir um mais novo.** São poucas construções. As minúsculas passam por uma função `lower` com `tr`; os `case` saem de `$( )` ou usam `(padrão)`; as contagens passam por `tr -d ' '`; o array usa `${vars[@]+"${vars[@]}"}`. A alternativa, pedir `brew install bash`, põe uma barreira em quem só quer atualizar o mod.

**D9. O teste do manual é que muda.** O `manual.py` devolve o caminho real de propósito. A fixture passa a guardar `Path(...).resolve()` em `self.tmp`.

**D10. Os testes que simulam várias esperas têm limite de 30 s.** O runner do macOS leva quase o dobro do tempo de um Mac local, e um teste passou dos 5 s padrão por 29 ms. O projeto já usa `timeoutMs: 30_000` em testes assim. Alternativa: um limite maior para todos, que esconderia um teste travado.

## Risks / Trade-offs

- [Um script novo volta a usar bash 4] → o job do macOS falha.
- [O instalador é baixado da internet a cada execução] → a versão é fixa e a fonte é a oficial. Se ele estiver fora do ar, o job falha com a causa.
- [Num fork, o Actions vem desligado] → a seção do README diz como ligar.
- [Minutos de macOS custam mais em repositório privado] → o repositório é público hoje.

## Migration Plan

1. Abrir um pull request com o workflow e ver os dois jobs passarem.
2. O dono do repositório pode então exigir os dois jobs no `main`.

Para desfazer, basta apagar o workflow. O `check.sh` continua servindo ao release.
