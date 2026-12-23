# Tasks

## 1. Ligação entre teste e cenário (`qualidade.py`)

- [x] 1.1 `ler_jest` grava `titulo`, e ele chega a `qualidade/execucoes/`. Testes: a fixture `jest.json` traz o título sem o grupo, `nome` e o filtro de `x` não mudam, e uma execução antiga sem o campo é lida.
- [x] 1.2 `_titulos` por runner (D1), no lugar da comparação de hoje. Testes: uma forma por linha da tabela; fora do `cargo`, o nome inteiro continua ligando; um cenário que contém o separador do runner e outro que começa com `Teste`; `???` continua sem ligar no `cargo`; um módulo Rust com o nome do cenário não o cobre; `itinerario` e `testemunha` não perdem o começo.
- [x] 1.3 Domínio dos cenários repetidos (D2). Testes: cada cenário do requisito "Domínio de um teste"; domínio no grupo (Vitest e Jest) e em camelCase; `identity/user-auth` só com o caminho inteiro; `proxy_http` não cita `proxy` quando `proxy-http` não tem o cenário; um cenário que contém o nome do domínio não o cita; arquivo absoluto fora da raiz ignorado.
- [x] 1.4 `nome_pedido` e `lugar` (D5). Testes: cada linha da tabela, domínio aninhado, algarismo e palavra reservada no `cargo`, cenário só de pontuação. Teste de ida e volta: para cada runner, o teste com o nome e o lugar pedidos, no formato que o runner grava, conta no domínio certo e não no outro, também com `@` no cenário depois da limpeza de D6. O formato vem de saída real: as fixtures de hoje para Vitest, Jest, Go, pytest e cargo, e uma captura nova, num projeto temporário, para `describe` no Pest, `describe` no `claude plugin test` e uma classe no PHPUnit. Se o separador real for outro, corrigir a tabela de D1.
- [x] 1.5 `faltam` em `specs.linhas` (D3). Testes: ordem, requisito, arquivo do delta numa change, o mesmo cenário em dois domínios da mesma change conta como dois, `repetido_em`, `sem_dominio` (falso quando o teste cita o outro domínio), `sem_teste` igual aos nomes de `faltam`, e sem execução completa `faltam` traz todos.

## 2. Aba Testes

- [x] 2.1 Tipos de `faltam` em `types/index.d.ts`, `shape` `tests-2` e linhas `cen:` em `rowsOf`, `fileOfRow` e `detailLinesOf` (D4). Testes em `tests/tests-tab.test.tsx`: 25 cenários alcançáveis na doca; filtro pelo cenário, com a spec aberta e fechada; `e` abre o `spec.md` do delta; `h` volta à spec; o cursor fica no cenário depois de `r`; `há teste com este nome, sem o domínio` no cenário e a contagem na spec; sem execução completa; a coluna direita do Workbench.
- [x] 2.2 `hooks/tests/ask.ts` (D6). Testes do texto: domínio inteiro, um cenário, change com dois domínios, cenário repetido, `sem_dominio`, sem `nome_pedido`, sem execução completa, nome com `@`, aspas e quebra de linha, e todas as ordens do requisito "Conteúdo do pedido de testes".
- [x] 2.3 Tecla `n`, botão `act-new-tests` e a linha em `TAB_KEYS.tests`. Testes: pela tecla e pelo botão, numa spec, num cenário e numa change com dois domínios, o prompt recebe o texto e nada é enviado (`submitted` vazio); o texto já digitado continua no prompt; um preenchimento recusado mostra o aviso; com filtro, o pedido traz todos; o rótulo com a contagem; spec completa e spec sem cenários só avisam; `1` no singular; fora da sub-aba Specs a tecla não aparece; `n` na ajuda; spec e cenário também no Workbench.

## 3. Documentação

- [x] 3.1 `README.md` do mod (sub-aba Specs, a regra do nome por runner, o domínio nos nomes repetidos, `n` na tabela de teclas) e `skills/qualidade/SKILL.md` (`faltam` e a regra). `scripts/check-docs.mts` confere os textos novos, e `node scripts/check-docs.mts` passa.

## 4. Integração

- [x] 4.1 `claude plugin validate mods/ec-studio`, `claude plugin test mods/ec-studio`, `scripts/test-scripts.sh`, `node scripts/check-docs.mts` e `openspec validate create-tests-from-specs` passam.
- [x] 4.2 Ponta a ponta num projeto Rust temporário, com dois domínios, um cenário de nome repetido e o mod carregado por `--plugin-dir`: `n` num domínio, enviar o pedido numa sessão real, `t`, e conferir que os testes criados contam no domínio certo e que nenhum arquivo de produção mudou. Se um teste sair com outro nome, corrigir o texto do pedido e repetir. Os outros runners ficam com a ida e volta de 1.4. Remover o projeto no fim.
- [x] 4.3 Comparar o `painel --json` novo com o da versão publicada (`git show ec-studio-v0.13.0:mods/ec-studio/skills/qualidade/scripts/qualidade.py`, numa pasta temporária) nos projetos com histórico e OpenSpec, só lendo: `~/Projects/ec-devkit-kit` (cargo) e `~/Projects/kanivet-cli` (go), se ainda existirem. Listar os cenários que mudaram. Cada perda tem nome repetido e nenhum teste que cite o domínio da linha; cada ganho tem um teste cujo nome, sem prefixo ou grupo, começa com o cenário. Outro motivo: corrigir antes de concluir.
