# Design

## Context

- `specs_painel` (`qualidade.py`) decide o que tem teste e devolve `linhas` com `sem_teste: string[]`. A aba só desenha. `coberto` compara o começo do título; no `cargo` usa `_so_palavras` e o último trecho de `a::b::c`, nos outros `normalizar` sobre o título inteiro.
- Sem runner reconhecido, a aba mostra só o aviso de hoje, sem sub-abas: não há onde usar `n`.
- Conferido em 2026-12-23 com as saídas reais de `tests/fixtures/saidas/`: Pest grava `it …`, pytest `test_…`, Vitest `Grupo > …`, Jest o `fullName` (grupo e título separados só por espaço), Go `TestX/sub_teste`. Nenhum liga hoje a um cenário nessas formas.
- Nomes repetidos existem: 10 em 273 pares domínio-cenário no `ec-devkit-kit` e 7 em 584 neste repositório.
- Os cenários de uma spec aberta são texto em `under`, cortado por `DETAIL_LINES`. Os testes de um arquivo, em Execução, já são linhas do cursor com `indent`.
- `toPrompt` (`hooks/agent.ts`) já põe texto no prompt sem enviar.

## Goals / Non-Goals

**Goals:** uma só regra de ligação, no script; o pedido e a regra dizendo a mesma coisa; nenhum teste ligado hoje deixar de ligar, salvo o caso do nome repetido.

**Non-Goals:** mudar a comparação pelo começo do título (`Regra nova` continua coberta por um teste de `Regra nova desligada`); ler o código dos testes; mudar os nomes gravados no histórico.

## Decisions

### D1. Títulos de um teste
`_titulos(teste, runner)` devolve as formas que valem para um teste, nesta ordem de passos:

1. Parte do `nome` gravado, sem alterar. No Jest, também do campo `titulo`.
2. Corta no separador do runner, no texto original. Cada trecho que vai de um separador até o fim é uma forma, além do nome inteiro: `A > B > c` dá `A > B > c`, `B > c` e `c`. Assim um cenário que contém o separador continua ligando.
3. Reduz cada forma com `_so_palavras`.
4. Para cada forma que começa com a palavra do prefixo, acrescenta a mesma sem ele. As duas valem: um cenário `Teste vazio` liga a `test_teste_vazio`.

| Runner | Separador | Prefixo |
|---|---|---|
| `cargo` | `::`, só o último trecho | `test` |
| `vitest`, `claude-plugin` | ` > ` | nenhum |
| `jest` | nenhum (usa `titulo`) | nenhum |
| `pest` | ` → ` | `it` |
| `phpunit`, `pytest` | nenhum: a classe não vem no `nome` | `test` |
| `go` | `/` | `test` |
| outro | nenhum | nenhum |

No `cargo`, o nome inteiro não vale, como hoje: um módulo não cobre um cenário. Nos outros, um grupo com o nome do cenário cobre, como hoje.

O runner é o da execução, não o do config atual. A comparação com `normalizar` sobre o nome inteiro, fora do `cargo`, continua valendo ao lado: um cenário só de pontuação não deixa de ligar.

No Jest, `ler_jest` passa a gravar `titulo` (o `title`) no teste, ao lado do `nome`. Trocar o `nome` quebraria `x`, que filtra por ele, e o histórico dos instáveis. Uma execução antiga, sem o campo, usa só o nome inteiro.

Alternativa descartada: uma marca no teste (comentário ou tag com o domínio). Exigiria ler o código de sete linguagens, e o painel só lê resultados.

### D2. Domínio
O domínio é o caminho da spec abaixo de `specs/` (`regras`, `identity/user-auth`).

**Repetição.** Para a linha de uma spec principal, um cenário é repetido quando existe em outra spec principal. Para a linha de uma change, quando existe em outra spec principal ou em outro domínio da mesma change. Outras changes ativas não entram: um rascunho não pode baixar a contagem de uma spec principal. O domínio que a change altera é o mesmo da principal, e não conta como repetição.

**Citação.** Num cenário repetido, o teste precisa citar o domínio:
1. Há três textos separados: o `arquivo` (relativo à raiz; um caminho absoluto de fora dela, ou vazio, não cita nada, e só o `nome` pode citar), o que vem antes do cenário no `nome` e o que vem depois. O trecho do cenário fica fora: `Regras vazias` não cita `regras`. Se várias formas de D1 ligam, vale a mais curta. No Jest, o que vem antes é o `nome` sem o `titulo` do fim.
2. Cada texto é separado no camelCase (`ProxyHttpTest` vira `Proxy Http Test`) e reduzido com `_so_palavras`. O domínio também: `identity/user-auth` vira `identity user auth`, e precisa aparecer inteiro.
3. Os domínios são procurados do mais longo para o mais curto, entre os da linha (numa spec principal, só as principais; numa change, também os dela), e cada trecho achado não serve a outro. `proxy_http` nunca cita `proxy`, mesmo que `proxy-http` não tenha o cenário.
4. Os citados no `nome` valem antes dos citados no `arquivo`: com o domínio repetido no nome, o arquivo não é olhado. Se o mesmo lugar cita dois, o teste conta nos dois, porque diz os dois.

`sem_dominio` é verdadeiro quando há um teste com o nome do cenário que não cita nenhum dos domínios repetidos. Um teste que cita só o outro domínio não o liga.

### D3. Dados para a aba
Cada linha de `specs.linhas` ganha `faltam`, uma entrada por cenário sem teste, na ordem da spec:

`{ cenario, dominio, requisito, arquivo, repetido_em: string[], sem_dominio: boolean, nome_pedido, lugar }`

`sem_teste` continua, com os nomes, porque a skill `qualidade` o documenta. A identidade numa change é o par domínio e cenário. `total` e `com_teste` contam esses pares. O `shape` do átomo `tests` sobe para `tests-2`: um painel guardado pela versão anterior é relido.

### D4. Linhas e teclas
Em `rowsOf`, a spec aberta desenha os `faltam` como linhas `cen:<tipo>:<nome>|<dominio>|<cenario>`, com `indent: 2`, no lugar de `under`. A chave guarda os nomes, não a posição, para o cursor ficar no mesmo cenário depois de reler. Numa change com mais de um domínio, a linha mostra o domínio. Com `sem_dominio`, mostra `há teste com este nome, sem o domínio`.

- O filtro segue Execução: se a spec casa, todos os cenários ficam; se só cenários casam, a spec aparece com eles. Uma spec fechada com um cenário que casa também aparece, fechada.
- `fileOfRow` devolve o `arquivo` do cenário. `hasBack` e `back` já tratam `testsSpec`.
- `n` (`criar testes`) entra na legenda só na sub-aba Specs, com o cursor numa linha `spec:` ou `cen:`. O botão `act-new-tests` fica logo abaixo da linha do cursor, na doca e no Workbench: `criar <n> testes` na spec, `criar o teste` no cenário e na spec em que só falta um. Ele não é uma linha do cursor. Na sub-aba Specs, `n` é a primeira tecla da legenda, porque a doca estreita corta as últimas.
- Sem execução completa, `faltam` traz todos os cenários, e as linhas, a tecla e o botão funcionam igual. Durante uma execução também: valem os dados da última leitura.
- Com o cursor numa spec que tem cenários com `sem_dominio`, uma linha embaixo dela diz `<m> com teste sem o domínio`.
- Numa spec sem `faltam`, com ou sem cenários, `n` grava `nenhum cenário sem teste` em `notice`, como `NOT_A_FILE` já faz.

### D5. O nome pedido
O script também calcula o nome a pedir, para a regra e o pedido ficarem no mesmo lugar e um teste conferir a ida e a volta. Cada entrada de `faltam` traz `nome_pedido` e `lugar`:

| Runner | `nome_pedido` | `lugar` (domínio `proxy-http`) |
|---|---|---|
| `cargo` | função `lote_com_filtro` | módulo `proxy_http` |
| `pytest` | `test_lote_com_filtro` | arquivo `test_proxy_http.py` |
| `phpunit` | `test_lote_com_filtro` | arquivo `ProxyHttpTest.php` |
| `go` | `t.Run("Lote com filtro", …)` | função `TestProxyHttp` |
| `pest`, `vitest`, `jest`, `claude-plugin` | título `Lote com filtro` | `describe("proxy-http", …)` |
| outro | título `Lote com filtro` | arquivo com `proxy-http` no nome |

- `identity/user-auth` vira `identity_user_auth` ou `IdentityUserAuth`.
- No `cargo`, um nome que começa com algarismo ou é palavra reservada ganha `test_`.
- Um cenário só de pontuação não tem nome possível no `cargo`, no `pytest` e no `phpunit`: `nome_pedido` vem vazio, e o pedido diz que ele não pode ser ligado.
- O runner é o do config; sem config, o detectado. Se ele difere do da última execução, a contagem se acerta na próxima completa.

### D6. O pedido
Um módulo novo, `hooks/tests/ask.ts`, sem motor, monta o texto. Exemplo, `cargo`:

```
Crie os testes que faltam para estes cenários do OpenSpec:

Domínio regras (@openspec/specs/regras/spec.md). Lugar dos testes: módulo `regras`.
- "Regra nova": função `regra_nova`
- "Início": função `inicio` (o nome se repete em proxy-http: o lugar é obrigatório)
- "Fim": função `fim` (o nome se repete em eventos: o lugar é obrigatório; já há teste com este nome, sem o domínio)

A aba Testes liga o teste ao cenário pelo nome (runner cargo). O nome pode continuar depois do pedido, mas tem que começar por ele.
Siga as convenções do projeto para o resto. Se já houver um lugar para os testes do domínio, use-o, exceto onde o lugar é obrigatório.

- Antes de criar, procure um teste que já cubra o cenário. Se houver e cobrir só ele, renomeie-o ou mova-o.
- Se um teste cobre vários cenários ou domínios, mantenha-o e crie um para cada cenário pedido.
- Escreva só testes: não altere código de produção.
- Se um teste falhar porque o código não cumpre a spec, deixe-o como a spec pede e relate a divergência.
- Se um cenário não der para testar, relate o motivo, sem criar um teste vazio.
Ao terminar, rode os testes novos. A contagem muda com `t`, na aba Testes.
```

Variações: para um cenário, a primeira linha é `Crie o teste que falta para este cenário do OpenSpec:`. Para uma change, um bloco por domínio, com o `spec.md` do delta. Sem execução completa, entra antes das ordens `Não há execução completa dos testes: não se sabe quais destes cenários já têm teste.`

Todos os cenários da linha entram, mesmo com o filtro ativo; o rótulo do botão mostra esse total. `toPrompt` insere no cursor do prompt e não apaga o que a pessoa digitou; se falhar, avisa, como hoje.

Os nomes vêm de arquivos do repositório. Antes de entrar no texto, caracteres de controle viram espaço, `"` vira `'` e `@` vira espaço, tanto no cenário quanto no `nome_pedido`, para um nome não anexar arquivo. A comparação troca toda pontuação por espaço, então a ligação não muda. Os caminhos passam pela mesma limpeza. A pessoa lê o pedido antes de enviar.

Alternativa descartada: uma skill nova para escrever testes. O pedido cabe num texto, e a pessoa pode ajustá-lo.

## Risks / Trade-offs

- [Testes de cenários repetidos deixam de contar] → a linha diz `há teste com este nome, sem o domínio`, e o pedido manda renomear em vez de duplicar.
- [O caminho cita um domínio por acaso, como `tests/eventos/` num teste de `capturas`] → só pesa em nomes repetidos; o README explica a regra.
- [Um teste escrito para o domínio novo de uma change conta também na spec principal que tem o mesmo cenário, até a change ser arquivada] → preço de um rascunho não mexer nas specs principais.
- [Um runner que não grava o arquivo do teste, com o domínio pedido só no caminho] → um cenário repetido não conta e a linha diz `sem o domínio`; a pessoa põe o domínio no nome do teste.
- [Um cenário cujo nome é o começo de outro conta com o teste do outro] → comportamento atual, mantido.
- [Um domínio com dezenas de cenários gera um pedido longo] → a pessoa pode cortar no prompt ou usar `n` num cenário só.
- [Cenário de uma change ainda não implementada] → o teste falha, e o pedido manda relatar.
