# Design

## Context

Quem roda e lê os testes é o `skills/qualidade/scripts/qualidade.py`; o mod só desenha o JSON que ele devolve. Cada runner é uma entrada de `RUNNERS`, com um leitor por formato (`ler_resultado`, `ler_cobertura`) e um ramo em `montar_argv` e `filtro_falhados`.

O comportamento do cargo foi medido num workspace de teste (cargo 1.99.1 e 1.100.1, cargo-llvm-cov 0.9.4):

- `--format junit`, `--format json` e `--report-time` do libtest só funcionam no nightly. No estável, a saída é texto, sem tempo por teste.
- Sem `--no-fail-fast`, o cargo para no primeiro alvo com falha, e os seguintes não rodam.
- A linha `Running tests/integra.rs (<executável>)` traz o caminho relativo ao pacote. Dois pacotes com `tests/integra.rs` ficam iguais, e no cargo 1.99 o caminho do executável também não diz o pacote.
- `--message-format=json-render-diagnostics` intercala na saída uma linha JSON por artefato, com `executable`, `manifest_path` e `target.src_path`. Os erros de compilação continuam em texto.
- O rustdoc separa os filtros por espaço. Por isso, `--exact` nunca acha um doctest, cujo nome é `src/lib.rs - triplo (line 7)`.
- `--doc` não pode ser combinado com `--lib`, `--test` e similares. `--workspace` anula `-p`.
- Com `-p a -p b --lib`, um pacote sem lib é ignorado, sem erro.
- Um erro de compilação em um pacote impede todos os alvos de rodar: não sai nenhuma linha `Running`.
- Um aborto corta a saída do alvo antes da linha `test result:`, mesmo depois de outro teste já ter impresso `FAILED`.
- Com `--ignore-run-fail`, o `cargo llvm-cov` sai com 0 mesmo com falhas, mas imprime as mesmas linhas `error: test failed` e `error: N targets failed`.
- `-q` esconde as linhas `Running`.
- O `cargo llvm-cov` recusa `--message-format`, mas o `cargo llvm-cov test` aceita. Os dois passam `--tests` ao cargo, então os doctests não rodam com cobertura.
- Com um teste falhando, o `cargo llvm-cov` só grava o relatório com `--ignore-run-fail`, que não pode ser combinado com `--no-fail-fast` e já inclui o efeito dele.
- Sem o `llvm-tools`, o `cargo llvm-cov` pergunta se pode instalá-lo e trata stdin vazio como "sim". O script roda com stdin vazio, então `c` alteraria o toolchain da pessoa sem avisar.

## Goals / Non-Goals

**Goals:**
- Suportar o cargo dentro da estrutura atual do script, sem mudar a dos outros runners.
- Cada teste guarda o pacote, o alvo e o módulo de onde veio, para `a` e `x` não precisarem de outra chamada ao cargo.

**Non-Goals:**
- Um parser para `println!` de threads que escapam da captura do libtest, ou para `--nocapture`.
- Seguir `#[path = "…"]` ao procurar o arquivo de um módulo.

## Decisions

### D1. Config do runner

| campo | valor |
|---|---|
| `runner` | `cargo` |
| `formato` | `cargo-texto` (lido da saída, como `go-json`) |
| `comando` | `cargo test --workspace --no-fail-fast` |
| `args_resultado` | `--message-format=json-render-diagnostics` |
| `comando_cobertura` | `cargo llvm-cov test --workspace --ignore-run-fail` |
| `args_cobertura` | `--lcov --output-path={cov}` |
| `formato_cobertura` | `lcov`, em `qualidade/tmp/cobertura.lcov` |

`detectar_runner` testa `Cargo.toml` por último. Um projeto maturin com pytest, por exemplo, continua em `pytest`.

*Alternativas descartadas:* o nightly, que exige outro toolchain; e o `cargo-nextest`, que tem JUnit e tempos, mas é outra ferramenta, não roda doctests e não foi o pedido.

### D2. Montagem do argv
No cargo, o que vem depois de `--` vai para o binário de teste. Se a pessoa editar `comando` para terminar em `-- --test-threads=1`, a concatenação simples poria os argumentos do cargo no lugar errado. Para o runner `cargo`, `montar_argv` separa `comando` (ou `comando_cobertura`) no primeiro `--`. Os argumentos de resultado, de cobertura e os seletores entram antes dele; os filtros, no fim. Sem nada depois, o `--` não aparece.

Em `a` e `x`, o script também tira do comando os argumentos que escolhem pacote ou alvo (D5). É a mesma exceção que o Go já tem com `./...`.

### D3. Leitura da saída (`ler_cargo`)
O `rodar_processo` já junta stdout e stderr num canal só. O cargo espera cada binário terminar antes de escrever a linha seguinte, então a ordem dos blocos é a real. O leitor recebe também o código de saída e se o tempo esgotou.

1. Tira os códigos ANSI (`CARGO_TERM_COLOR=always` os liga mesmo sem terminal).
2. As linhas `{"reason":"compiler-artifact",…}` com `executable` formam o mapa executável → pacote, tipo do alvo, nome e `src_path`. O nome do pacote vem de `[package] name` do `manifest_path`, lido por regex, porque o script aceita Python 3.9, que não tem `tomllib`. Se a leitura falhar, vale o nome da pasta do manifesto.
3. A saída é cortada em blocos, um por linha `Running … (<executável>)` ou `Doc-tests <crate>`. O executável, resolvido contra a raiz, acha o alvo no mapa. Um bloco de doctests acha o pacote pelo artefato de lib (`kind` lib, rlib, dylib, cdylib, staticlib ou proc-macro) com o mesmo nome de crate.
4. Num bloco, `test <nome> ... ok|FAILED|ignored[, motivo]` é um teste. Só valem as linhas fora das seções de falha, porque a saída capturada de um teste pode imitar uma dessas linhas. Um bloco de doctests pode ter mais de um `running N tests` (edition 2024).
5. O nome perde os sufixos ` - should panic`, ` - compile` e ` - compile fail`, que não fazem parte do filtro.
6. A mensagem de uma falha é a seção `---- <nome> stdout ----`, até a próxima seção ou a lista final `failures:`.
7. Se o bloco termina em `error: test failed, to rerun pass …` (ou `error: doctest failed`), e nenhum teste dele falhou ou a linha `test result:` não veio, entra um teste sintético `(o alvo terminou sem resultado)`, com o estado `falhou` e o texto do bloco na mensagem. O arquivo é o `src_path` do alvo; num bloco de doctests, o da lib. Cobre abort, segfault, `process::exit` e `harness = false`.
8. Rede de segurança: se há blocos, nenhuma falha foi lida, o tempo não esgotou, e o código de saída não é 0 ou há uma linha `error: N target(s) failed`, entra uma falha geral `(o cargo saiu com erro)`, no arquivo `Cargo.toml`, com o fim da saída na mensagem. Um erro nunca vira sucesso, mesmo com um texto que o leitor não conhece.
9. Sem nenhum bloco, o resultado é `None`: a aba diz `o comando saiu com <código> sem resultado`. É o caso do erro de compilação e do `-q`. Com blocos, sem testes e com código 0, é uma lista vazia.
10. Com o tempo esgotado, valem os testes já lidos, e o bloco cortado não gera falha sintética.

Sem as linhas JSON (a pessoa tirou `args_resultado`), o arquivo vem da linha `Running`, relativo ao pacote, e o pacote fica vazio. É uma leitura degradada: num workspace o arquivo pode não abrir, e os testes repetidos recebem o sufixo de D4.

### D4. Arquivo de cada teste
- **Unitário ou de integração:** parte do `src_path` do alvo. Dos segmentos do nome, menos o último (a função), procura o prefixo mais longo com `<pasta do src_path>/a/b.rs` ou `…/a/b/mod.rs` existente. Sem nenhum, vale o próprio `src_path`. Assim `calc::tests::soma` aparece em `src/calc.rs`, e o `e` abre o arquivo certo.
- **Doctest:** o texto antes de ` - ` já é o arquivo, relativo à raiz do workspace. O nome mostrado é o resto (`triplo (line 7)`).

Cada teste ganha `cargo: { "pacote", "alvo", "modulo" }`: `alvo` é o seletor (`["--lib"]`, `["--test", "integra"]`, `["--bin", "app"]`, `["--example", …]`, `["--bench", …]` ou `["--doc"]`), e `modulo` sai do caminho do arquivo em relação à pasta do `src_path` da lib ou do alvo (`calc/mod.rs` → `calc`; vazio na raiz do crate), e por isso existe também para os doctests. `id` é o nome completo.

O par arquivo e nome identifica o teste no painel. Se dois alvos incluem o mesmo módulo (`tests/common/mod.rs`), o segundo teste igual recebe o sufixo ` (<nome do alvo>)` no nome (e um número, se ainda repetir), mas não no `id`.

### D5. `a` e `x`
O princípio é nunca deixar de fora um teste pedido em silêncio. Quando não dá para separar, roda a mais, com `aviso`. O histórico só diz de que pacotes e alvos o arquivo é. Quais testes rodar não sai dele, porque a última execução pode ser um `x` (só as falhas) ou um `c` (sem doctests), e a pessoa pode ter escrito testes novos.

Nos dois casos entra `-p` para cada pacote envolvido. Antes, o script tira do comando os argumentos que escolhem pacote ou alvo, nas formas `--x valor` e `--x=valor`: `--workspace`, `--all`, `--exclude`, `-p`/`--package`, `--lib`, `--bin(s)`, `--test(s)`, `--example(s)`, `--bench(es)`, `--all-targets` e `--doc`. Os outros (`--features`, `--release`…) ficam.

`a`, com os pacotes e alvos de todos os testes do arquivo no histórico guardado, inclusive os sintéticos:

| arquivo | argv depois do comando |
|---|---|
| de um alvo de lib (ou visto num doctest), num módulo | sem seletor; `-- <modulo>:: <arquivo>` (o caminho pega os doctests) |
| de um alvo de lib, raiz do crate | sem seletor nem filtro: o pacote inteiro, com aviso |
| só de outros alvos (`--test`, `--bin`…), num módulo | seletores; `-- <modulo>::` |
| só de outros alvos, raiz do crate | seletores, sem filtro: o alvo inteiro |

Com mais de um pacote ou módulo, os `-p` e os filtros se somam. Se um dos módulos é a raiz do crate, não há filtro.

`x`, sobre as falhas da última execução:

| falhas | argv depois do comando |
|---|---|
| só testes com nome | seletores dos alvos; `-- --exact <nomes>` |
| só doctests | `--doc -- <arquivos>`, com aviso |
| doctests e testes com nome | sem seletor; `-- <nomes> <arquivos>`, sem `--exact`, com aviso |
| alguma sintética | sem seletor nem filtro: os pacotes inteiros, com aviso |

O filtro de doctests é o caminho do arquivo, que só casa com doctests. Um caminho com espaço não serve de filtro: roda o pacote inteiro, com aviso. O aviso é `o cargo não separa esses testes: rodaram outros junto`. Só as linhas marcadas o geram: homônimos e módulos de mesmo final (`calc::` em `outro_calc::`) rodam a mais sem aviso.

Sem o pacote (config sem as linhas JSON, a falha geral de D3 item 8, ou um arquivo fora do histórico), `a` e `x` rodam o comando sem mudança, com o mesmo aviso.

**Conferência depois de rodar:** um teste renomeado, ou que só existe com uma feature ligada pelo workspace, sumiria com `0 testes` e sucesso. Sem tempo esgotado e com resultado lido:
- em `x`, se algum teste com nome pedido não aparece no resultado, o aviso passa a ser `<n> dos testes pedidos não foram encontrados: t roda todos`. Os doctests são comparados sem a linha, e as sintéticas não entram;
- em `a`, o mesmo papel é de `nenhum teste encontrado em <arquivo>: t roda todos`, se nenhum teste do arquivo aparece.

*Alternativa descartada:* rodar o cargo duas vezes, uma para os testes e outra para os doctests. A confirmação do config mostra um argv só, e uma execução é um processo só.

### D6. Cobertura
`ler_lcov` lê `SF:` e `DA:<linha>,<contagem>`. A porcentagem do arquivo é linhas com contagem > 0 ÷ linhas `DA`; o total soma as linhas de todos. As linhas com zero viram as faixas de `sem_cobertura`. `FN` e `BR` são ignorados, e uma linha repetida fica com a maior contagem.

Para o runner `cargo`, `rodar_processo` recebe o ambiente com `CARGO_LLVM_COV_SETUP=no`, mesmo que a pessoa tenha definido outro valor: `yes` autorizaria a instalação. Com isso, a falta do `llvm-tools` é um erro com texto conhecido, e não uma instalação.

| texto na saída | dica |
|---|---|
| ``no such command: `llvm-cov` `` | `cobertura indisponível: instale cargo-llvm-cov` |
| `failed to find llvm-tools` | `cobertura indisponível: rode rustup component add llvm-tools` |

Nos dois casos os testes não rodam, e a execução é gravada com `sem_resultado`. Por isso `specs_painel` passa a pular as execuções com `sem_resultado` ao procurar a última completa. Vale para todos os runners.

### D7. Começo da saída
Com muitas dependências, as 40 linhas de `saida_inicio` seriam só `Compiling …` e JSON, e o erro ficaria escondido. Para o `cargo`, o script tira antes as linhas JSON de mensagem do cargo e as de progresso (`Compiling`, `Checking`, `Downloading`, `Downloaded`, `Updating`, `Locking`, `Blocking`, `Fresh`).

### D8. Lentos sem tempo
O `ms` fica `null`, e `lentos()` já devolve uma lista vazia, igual à de um projeto sem testes. O `painel` ganha o campo `lentos_sem_tempo`, verdadeiro quando a última `todos` tem testes não pulados e nenhum tem `ms`. Com ele, o `hooks/tests/tab.tsx` mostra `o runner não informa o tempo de cada teste`; `TestsPanel`, em `types/index.d.ts`, ganha o campo. Repartir a duração do alvo entre os testes daria números inventados.

### D9. Cenários pelo nome da função
Um nome de função em Rust não tem espaço nem pontuação. Só para execuções do runner `cargo`, `specs_painel` compara o último segmento do nome com o cenário depois de reduzir os dois: sem acentos, minúsculas, e cada sequência fora de letras e dígitos vira um espaço. A regra do prefixo é a mesma. Um cenário que fica vazio depois da redução não casa com nada. Os outros runners mantêm a comparação atual.

## Risks / Trade-offs

- [O texto do libtest não é uma interface estável] → As fixtures são saídas reais, e um formato não reconhecido cai em `sem resultado`, com o começo da saída, e não em sucesso.
- [A primeira compilação pode passar de 10 minutos] → A aba já avisa. O cargo aproveita o que compilou, então a próxima execução continua dali. O README recomenda compilar antes, num projeto grande.
- [`x` pode rodar um teste de mesmo nome em outro alvo selecionado] → Aceito: roda a mais, nunca a menos.
- [Um filtro `calc::` também casa com `outro_calc::`] → Idem.
- [A linha faz parte do nome de um doctest, e mudar o arquivo muda a identidade dele] → Aceito; só afeta a lista de instáveis.
- [Os doctests não entram na cobertura, então um `x` logo depois de um `c` não repete um doctest que falhava antes] → É a regra atual do `x`, que olha só a execução mais recente. O README avisa.
- [Uma versão do `cargo-llvm-cov` que não conheça `CARGO_LLVM_COV_SETUP` poderia instalar o `llvm-tools`] → Conferido só na 0.9.4. O README cita a versão testada.
