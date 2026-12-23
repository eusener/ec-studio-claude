---
change: cargo-test-runner
created: 2026-12-23
depends_on: []
issues: []
alerts: []
---

# Intent: cargo test na aba Testes

## Pedido original

> Use a skill openspec-propose para propor uma nova change: ajuste o ec-studio para suoprtar o cargo-test

## Problema

A aba Testes detecta e roda os testes de projetos PHP, JavaScript, Python, Go e de mods do Claude Code. Num projeto Rust, ela diz `nenhum runner de testes reconhecido`. Escrever o `qualidade/config.json` à mão não resolve, porque nenhum dos formatos aceitos lê a saída do `cargo test`. Quem trabalha em Rust fica sem a aba.

## Objetivo

Abrir a aba Testes num projeto Rust e usá-la como nos outros projetos: rodar a suíte, ver as falhas, rodar de novo só um arquivo ou só o que falhou, e medir a cobertura.

## Fora de escopo

- `cargo-nextest` e outros runners de Rust.
- Tempo por teste: o `cargo test` estável não o informa, e a change não troca para o toolchain nightly.
- Instalar o `cargo-llvm-cov` ou componentes do rustup pela pessoa.
- Projetos em que o `Cargo.toml` não está na raiz do git (por exemplo, `src-tauri/Cargo.toml`) e raízes com mais de um runner ao mesmo tempo.
- Benchmarks (`cargo bench`).

## Critérios de sucesso

- Num projeto com `Cargo.toml` na raiz e sem marcador de outro runner, a aba detecta o cargo sem configuração manual.
- `t` mostra os testes unitários, de integração e doctests, com o arquivo e a mensagem das falhas, também num workspace com vários pacotes.
- `a` e `x` rodam de novo o que a pessoa pediu, e nunca deixam de fora um teste pedido.
- `c` mostra a cobertura, ou diz o que falta instalar, sem instalar nada.
- Uma falha que não é de um teste (erro de compilação, processo abortado) aparece como falha, e não como sucesso.
- Os projetos que já têm um runner detectado continuam com o mesmo.

## Premissas e restrições

- "cargo-test" é o comando `cargo test` do toolchain estável.
- O suporte cobre o que a aba já faz com os outros runners, inclusive a cobertura e a ligação com os cenários do OpenSpec.
- A cobertura usa o `cargo-llvm-cov`, porque o cargo não mede cobertura sozinho.
- O comportamento foi medido com cargo 1.99.1 e 1.100.1 e com cargo-llvm-cov 0.9.4, no Linux. Versões mais antigas não foram testadas.
