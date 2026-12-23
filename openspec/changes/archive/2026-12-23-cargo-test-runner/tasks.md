# Tasks

Os testes do script ficam em `mods/ec-studio/skills/qualidade/tests/test_qualidade.py`. A docstring de cada teste que cobre um cenário começa com o nome do cenário. "Os testes do script passam" quer dizer `python3 -m unittest discover -s mods/ec-studio/skills/qualidade/tests -t mods/ec-studio/skills/qualidade/tests`.

## 1. Fixtures

- [x] 1.1 Num workspace temporário fora do repositório, gerar as saídas reais com o argv de D1 e copiá-las para `tests/fixtures/saidas/`, com o caminho da máquina trocado por `/projeto`: `cargo-workspace.txt` (dois pacotes com `tests/integra.rs`, módulo em arquivo próprio, falha unitária que imprime `test outro ... ok`, `should_panic`, ignorado com motivo, doctest que passa e que falha), `cargo-abort.txt` (abort, aborto depois de um `FAILED`, `harness = false` com erro e com sucesso, doctests da edition 2024 com `compile_fail` e `no_run`), `cargo-cobertura.txt` (o `c` com um teste falhando e um abort), `cargo-nao-compila.txt`, `cargo-sem-testes.txt`, `cargo-sem-llvm-cov.txt`, `cargo-sem-llvm-tools.txt` e `cargo.lcov`. Guardar também os arquivos `.rs` e `Cargo.toml` do workspace em `tests/fixtures/cargo/`, que os testes copiam para a raiz temporária, trocando `/projeto` por ela. O toolchain é temporário, para não alterar o da máquina: com `RUSTUP_HOME` e `CARGO_HOME` numa pasta temporária, `rustup toolchain install stable --profile minimal -c llvm-tools` e `cargo install cargo-llvm-cov`. A saída sem `llvm-tools` sai de `rustup component remove llvm-tools` nele, com `CARGO_LLVM_COV_SETUP=no`. Exige rustup e rede; sem eles, parar e avisar a pessoa, e não inventar as saídas. Pronto quando `grep -rnE '/home/|/tmp/' ` nas fixtures `cargo*` só acha o caminho relativo `qualidade/tmp/`.

## 2. Detecção, config e argv

- [x] 2.1 Runner `cargo` em `RUNNERS`, os formatos `cargo-texto` e `lcov` com o arquivo `cobertura.lcov`, e `Cargo.toml` por último em `detectar_runner` (D1). Testes: "Projeto Rust", "Cargo junto de outro runner" e o caso novo em `test_ordem_dos_marcadores`.
- [x] 2.2 `montar_argv` do cargo com a separação no primeiro `--` (D2), nos tipos `todos` e `cobertura`. Testes: "Comando do cargo com argumentos do binário de teste" e o argv exato de `t` e `c` com o config padrão.

## 3. Leitura do resultado

- [x] 3.1 `ler_cargo` (D3) e o arquivo de cada teste com o campo `cargo` (D4), ligados em `ler_resultado`. Testes: "Workspace com arquivos de mesmo nome", "Falha em mais de um alvo", "Teste no arquivo do módulo", "Saída de um teste que imita um resultado", "Processo de teste abortado", "Aborto depois de uma falha", "Erro do cargo não reconhecido" (código 101 sem linha de erro) e "Projeto Rust sem testes"; as falhas de `cargo-cobertura.txt`, com código 0. Com textos derivados das fixtures ou escritos no teste: ANSI, sem as linhas JSON, saída cortada por tempo esgotado, alvos `--bin`, `--example` e `--bench`, e módulo repetido em dois alvos.
- [x] 3.2 `saida_inicio` sem progresso nem JSON para o `cargo` (D7). Teste: "Erro de compilação", com 60 linhas `Compiling` antes do erro.

## 4. `a` e `x`

- [x] 4.1 Filtros de `a` e `x` do cargo (D5), a retirada dos argumentos que escolhem pacote ou alvo, o `aviso` na execução e a conferência depois de rodar. `cmd_rodar` passa a `montar_argv` os testes do arquivo no histórico. Testes: "Arquivo de um módulo Rust", "a depois de uma execução com cobertura", "Teste pedido que não existe mais", "Arquivo sem testes", "Só os que falharam no cargo", "Doctest que falhou"; o argv e o aviso de cada linha das duas tabelas de D5; um comando com `--exclude x`, `--package=y` e `--features z`; e os casos sem pacote conhecido e com um arquivo fora do histórico.

## 5. Cobertura

- [x] 5.1 `ler_lcov` e as duas dicas em `DICAS_COBERTURA` (D6). Testes: "Cobertura de um projeto Rust" (porcentagens, faixas e a falha em `testes`) e "Sem cargo-llvm-cov", com as fixtures.
- [x] 5.2 `CARGO_LLVM_COV_SETUP=no` no ambiente do runner `cargo`, mesmo com outro valor já definido (D6). Testes: "Sem llvm-tools", com a fixture, e um runner falso que imprime a variável: `no` com ela ausente e com ela em `yes`; com outro runner, ela não muda.

## 6. Painel

- [x] 6.1 `specs_painel`: pular execuções com `sem_resultado` e comparar pelo nome da função no `cargo` (D6, D9). Testes: "Cenário pelo nome da função Rust", "Execução sem resultado não apaga a contagem" e um cenário só com pontuação, que não casa com nada.
- [x] 6.2 `lentos_sem_tempo` no `painel` e em `types/index.d.ts`, e o texto da sub-aba Lentos em `hooks/tests/tab.tsx` (D8). Teste do script com testes sem tempo e com um projeto sem testes, que não liga o campo. Teste "Runner sem tempo por teste" em `mods/ec-studio/tests/tests-tab.test.tsx`; `claude plugin test` passa em `mods/ec-studio`.
- [x] 6.3 README do mod, seção Aba Testes: a detecção, os valores novos da tabela do config, `a` e `x` no cargo, `cargo-llvm-cov` (com a versão testada, 0.9.4) e `llvm-tools`, doctests fora da cobertura, Lentos sem tempo, o nome da função nos cenários e a dica da primeira compilação. Acrescentar `cargo test`, `cargo-texto`, `lcov`, `cargo-llvm-cov`, `llvm-tools` e `doctests` aos textos da Aba Testes em `scripts/check-docs.mts`; `node scripts/check-docs.mts`, na raiz do repositório, passa.

## 7. Verificação integrada

- [x] 7.1 Rodar o `qualidade.py` de verdade no workspace da tarefa 1.1, com o toolchain temporário: `detectar --gravar`, depois `rodar` com `todos`, `arquivo` (um módulo e um `tests/integra.rs`), `falhados` e `cobertura`, e `arquivo` num módulo com doctests logo depois de `cobertura`. Por fim, `cobertura` sem o `llvm-tools`. Pronto quando:
  - as contagens, o arquivo e a mensagem de cada falha batem com a saída do cargo;
  - nenhum teste pedido por `arquivo` ou `falhados` ficou de fora, e os que rodaram a mais têm o aviso, ou são homônimos ou de um módulo de mesmo final;
  - o total de linhas bate com o `cargo llvm-cov report`;
  - `rustup component list --installed` é igual antes e depois do caso sem `llvm-tools`.
- [x] 7.2 Na raiz do repositório, `scripts/test-scripts.sh`, `claude plugin test` em `mods/ec-studio` e `openspec validate cargo-test-runner` passam. Sem `--strict`, que reprova requisitos com mais de 500 caracteres e já reprova a spec principal `test-management`.
