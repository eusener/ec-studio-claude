# Spec Delta

## ADDED Requirements

### Requirement: Pedido de testes novos
Na sub-aba Specs, `n` e o botão `criar testes` SHALL pôr no prompt, sem enviar, o pedido dos testes que faltam. Na linha de uma spec ou change, o pedido cobre todos os cenários sem teste dela. Na linha de um cenário, só ele. Sem cenário sem teste, nada vai ao prompt, e a aba diz `nenhum cenário sem teste`. O filtro não reduz o pedido, e o texto que já estava no prompt continua lá.

#### Scenario: Testes de um domínio
- **WHEN** o cursor está na spec `regras`, com 25 cenários sem teste, e a pessoa tecla `n`
- **THEN** o prompt recebe um pedido com o caminho do `spec.md` e os 25 cenários, e nada é enviado

#### Scenario: Teste de um cenário
- **WHEN** a spec `regras` está aberta, o cursor está no cenário `Regra nova` e a pessoa tecla `n`
- **THEN** o pedido cita só `Regra nova`, com o domínio `regras`

#### Scenario: Testes de uma change
- **WHEN** a change ativa `add-export` tem cenários sem teste em dois domínios, e a pessoa tecla `n` nela
- **THEN** o pedido agrupa os cenários por domínio, cada um com o `spec.md` da change

#### Scenario: Nada a criar
- **WHEN** o cursor está numa spec com todos os cenários cobertos e a pessoa tecla `n`
- **THEN** a aba diz `nenhum cenário sem teste`, e o prompt não muda

#### Scenario: Botão criar testes
- **WHEN** o cursor está numa spec com 25 cenários sem teste
- **THEN** a aba mostra o botão `criar 25 testes`, que faz o mesmo que `n`

#### Scenario: Pedido com o filtro ativo
- **WHEN** o filtro mostra 3 dos 25 cenários sem teste de `regras`, o cursor está em `regras` e a pessoa tecla `n`
- **THEN** o pedido traz os 25

### Requirement: Conteúdo do pedido de testes
O pedido SHALL trazer, para cada cenário, o nome do teste e o lugar dele no runner do projeto. Um teste criado com esse nome nesse lugar conta no cenário e no domínio certos depois de uma execução completa. Se o nome do cenário só tem pontuação e o runner pede um nome de função, o pedido diz que ele não pode ser ligado. O pedido SHALL mandar:
- procurar antes um teste que já cubra só o cenário e, se houver, renomeá-lo em vez de criar outro;
- manter um teste que cobre vários cenários ou domínios, e criar um para cada cenário pedido;
- não alterar código de produção;
- relatar, sem afrouxar o teste, o que falhar por divergência entre spec e código;
- relatar o cenário que não dá para testar, em vez de criar um teste vazio.

#### Scenario: Nome no runner do projeto
- **WHEN** o runner é `pytest` e o pedido cita o cenário `Lote com filtro`
- **THEN** o pedido traz o nome `test_lote_com_filtro`

#### Scenario: Nome pedido liga ao cenário
- **WHEN** um teste tem o nome e o lugar pedidos para o cenário `Início` de `proxy-http`, repetido em `regras`, em qualquer runner que a aba conhece
- **THEN** ele conta em `proxy-http` e não conta em `regras`

#### Scenario: Runner desconhecido
- **WHEN** o `qualidade/config.json` usa um runner que a aba não conhece
- **THEN** o pedido manda começar o título do teste com o nome do cenário

#### Scenario: Cenário repetido no pedido
- **WHEN** o cenário `Início` existe em `regras` e em `proxy-http`, e o pedido é de `regras`
- **THEN** o pedido avisa que o nome se repete em `proxy-http` e que o lugar com `regras` é obrigatório

#### Scenario: Nome de cenário com arroba
- **WHEN** o nome de um cenário contém `@src/main.rs`
- **THEN** o texto do pedido não tem essa arroba, e nenhum arquivo é anexado por causa dela

#### Scenario: Pedido sem execução completa
- **WHEN** o projeto não tem execução completa e a pessoa tecla `n` numa spec
- **THEN** o pedido traz todos os cenários e avisa que não se sabe quais já têm teste

### Requirement: Cursor nos cenários sem teste
Com uma spec ou change aberta na sub-aba Specs, cada cenário sem teste SHALL ser uma linha do cursor, sem limite de quantidade na doca. `f` também filtra pelo nome do cenário, `e` abre o `spec.md` do cenário, e `h` fecha a lista e volta à linha da spec.

#### Scenario: Lista longa na doca
- **WHEN** a pessoa abre na doca uma spec com 25 cenários sem teste
- **THEN** o cursor alcança os 25

#### Scenario: Filtro pelo cenário
- **WHEN** a spec `regras` está aberta e a pessoa filtra por `asterisco`
- **THEN** a lista mostra `regras` e só os cenários dela com `asterisco` no nome

### Requirement: Domínio de um teste
Quando o mesmo nome de cenário existe em mais de um domínio, um teste SHALL contar só no domínio que ele cita. O teste cita um domínio quando o nome do domínio aparece como palavras inteiras no caminho do arquivo ou no nome do teste, fora do trecho que é o nome do cenário. Um trecho que cita um domínio não cita outro contido nele. O domínio citado no nome do teste vale antes do citado no caminho; se o mesmo lugar cita dois, o teste conta nos dois.

Na linha de uma spec principal, só as specs principais fazem um cenário ser repetido. Na de uma change, as principais e os domínios da própria change.

#### Scenario: Cenário repetido com o domínio no arquivo
- **WHEN** `Início` existe em `regras` e em `proxy-http`, e o único teste com esse nome é `inicio`, em `src/regras/testes.rs`
- **THEN** o cenário conta em `regras` e continua sem teste em `proxy-http`

#### Scenario: Cenário repetido sem o domínio
- **WHEN** `Início` existe em `regras` e em `proxy-http`, e o único teste com esse nome é `inicio`, em `tests/geral.rs`
- **THEN** o cenário não conta em nenhum dos dois, e a linha dele diz `há teste com este nome, sem o domínio`

#### Scenario: Domínio contido em outro
- **WHEN** `Início` existe em `proxy` e em `proxy-http`, e o teste está em `tests/proxy_http.rs`
- **THEN** ele conta só em `proxy-http`

#### Scenario: Domínio no nome e outro no arquivo
- **WHEN** `Banco lento` existe em `regras` e em `eventos`, e o teste é `regras::banco_lento`, em `tests/eventos.rs`
- **THEN** ele conta só em `regras`

#### Scenario: Rascunho de change com o mesmo cenário
- **WHEN** `Início` está coberto em `regras`, e uma change ativa cria o domínio `painel` com um cenário `Início`
- **THEN** `Início` continua coberto em `regras`, e na change pede um teste que cite `painel`

#### Scenario: Cenário de um domínio só
- **WHEN** `Regra nova` existe só em `regras`, e o teste `regra_nova` está em `tests/geral.rs`
- **THEN** o cenário conta em `regras`

## MODIFIED Requirements

### Requirement: Cenários do OpenSpec com teste
A sub-aba Specs SHALL listar cada spec principal e cada change ativa do OpenSpec, com `<k> de <n> cenários com teste`. A tecla `l` abre a lista dos cenários sem teste.

O que conta como cenário:
- numa change, os cenários dos requisitos ADDED e MODIFIED, sem repetir um nome no mesmo domínio; os de REMOVED não entram;
- um cenário tem teste quando o título de algum teste da última execução completa começa com o nome do cenário, sem distinguir maiúsculas, acentos, `_`, espaços nem pontuação;
- o título vale inteiro ou sem o grupo em que o teste está, e com ou sem o prefixo do runner (`it` no Pest; `test` no PHPUnit, no pytest, no Go e no `cargo`);
- no `cargo`, só vale o nome da função, sem os módulos.

Uma execução que terminou sem resultado não conta como execução completa.

Sem execução completa, a sub-aba lista os cenários sem a contagem e diz `nenhuma execução completa ainda`. Sem OpenSpec no projeto, diz `este projeto não usa OpenSpec`.

#### Scenario: Cenário pelo nome do teste
- **WHEN** a spec `github-issues` tem o cenário `Lote com filtro`, e a última execução completa teve o teste `lote com filtro: one issue per visible problem`
- **THEN** esse cenário conta como coberto

#### Scenario: Change com cenários sem teste
- **WHEN** a change ativa `add-export` tem 5 cenários em requisitos ADDED e MODIFIED, e só 3 com teste
- **THEN** a linha dela diz `3 de 5 cenários com teste`, e `l` mostra os 2 que faltam

#### Scenario: Projeto sem OpenSpec
- **WHEN** a raiz do projeto não tem `openspec/`
- **THEN** a sub-aba Specs diz `este projeto não usa OpenSpec`

#### Scenario: Cenário pelo nome da função Rust
- **WHEN** a spec tem o cenário `Execução: só o que falhou`, e a última execução completa, do runner `cargo`, teve o teste `aba::tests::execucao_so_o_que_falhou`
- **THEN** esse cenário conta como coberto

#### Scenario: Execução sem resultado não apaga a contagem
- **WHEN** a última execução `todos` cobriu 3 de 5 cenários, e depois uma execução `cobertura` terminou sem resultado
- **THEN** a linha continua dizendo `3 de 5 cenários com teste`

#### Scenario: Nome com o prefixo ou o grupo do runner
- **WHEN** a última execução completa teve `test_lote_com_filtro` (pytest ou PHPUnit), `it lote com filtro` (Pest), `Issues > lote com filtro` (Vitest), `lote com filtro` dentro de um `describe` (Jest) ou `TestIssues/Lote_com_filtro` (Go)
- **THEN** o cenário `Lote com filtro` conta como coberto em cada um desses runners

### Requirement: Testes no Workbench
No Workbench, a coluna direita da aba Testes SHALL mostrar o item do cursor:
- a mensagem completa da falha de um teste;
- a lista de testes de um arquivo;
- a cobertura de um arquivo, com as faixas de linhas sem cobertura quando o formato as traz;
- os cenários sem teste de uma spec;
- o domínio, o requisito e o `spec.md` de um cenário sem teste.

#### Scenario: Falha no Workbench
- **WHEN** o Workbench está aberto na aba Testes com o cursor num teste que falhou
- **THEN** a coluna direita mostra a mensagem completa da falha

#### Scenario: Cenário no Workbench
- **WHEN** o Workbench está aberto na sub-aba Specs com o cursor no cenário `Regra nova`
- **THEN** a coluna direita mostra o domínio `regras`, o requisito do cenário e o caminho do `spec.md`
