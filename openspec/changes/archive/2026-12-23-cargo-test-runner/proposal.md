# Proposal

## Why

Num projeto Rust, a aba Testes diz `nenhum runner de testes reconhecido`, e nem um config escrito à mão resolve, porque nenhum formato aceito lê a saída do `cargo test`. O ec-studio já reconhece projetos Cargo na aba Projeto; falta a aba Testes.

## What Changes

- **Detecção:** `Cargo.toml` na raiz passa a ser o último marcador da detecção, depois do `go.mod`. Nenhum projeto já detectado muda de runner.
- **Execução:** `t` roda `cargo test` em todos os pacotes do workspace, sem parar no primeiro alvo com falha, e mostra os testes unitários, de integração e doctests no arquivo de código de cada um.
- **Falhas fora de um teste:** um alvo que aborta, ou que usa um harness próprio e sai com erro, aparece como falha. Um erro do cargo que o painel não reconhece também.
- **`a` e `x`:** rodam só os pacotes e alvos envolvidos. Quando o cargo não consegue separar só os testes pedidos (doctests, por exemplo), rodam alguns a mais, com aviso.
- **Cobertura:** `c` usa o `cargo-llvm-cov`, com o novo formato `lcov`. Se faltar o `cargo-llvm-cov` ou o `llvm-tools`, a aba diz o que instalar e não instala nada.
- **Lentos:** quando o runner não informa o tempo por teste, a sub-aba diz isso, em vez de mostrar uma lista vazia.
- **Specs:** um teste em Rust se liga ao cenário pelo nome da função (`lote_com_filtro` cobre `Lote com filtro`).
- **Correção:** uma execução que terminou sem resultado deixa de contar como a última completa na sub-aba Specs. Hoje ela faz todos os cenários aparecerem sem teste, e um `c` sem o `cargo-llvm-cov` cairia sempre nesse caso.

## Capabilities

### New Capabilities

Nenhuma.

### Modified Capabilities

- `test-management`: a detecção, os formatos do config, `a` e `x`, a cobertura, os lentos e a ligação com os cenários passam a cobrir o cargo; entra o requisito da leitura do `cargo test`.

## Impact

- `mods/ec-studio/skills/qualidade/scripts/qualidade.py`: o runner `cargo`, os formatos `cargo-texto` e `lcov`, os filtros e o ambiente do processo.
- `mods/ec-studio/skills/qualidade/tests/`: testes novos e fixtures de saídas reais.
- `mods/ec-studio/hooks/tests/tab.tsx`, `mods/ec-studio/types/index.d.ts` e `mods/ec-studio/tests/tests-tab.test.tsx`: o texto da sub-aba Lentos sem tempos.
- `mods/ec-studio/README.md`: a seção Aba Testes. `scripts/check-docs.mts`: os textos conferidos.
- Formato das execuções: cada teste do cargo ganha um campo opcional `cargo`. As execuções já gravadas continuam válidas.
- Dependência opcional, instalada pela pessoa: `cargo-llvm-cov`, só para `c`.
