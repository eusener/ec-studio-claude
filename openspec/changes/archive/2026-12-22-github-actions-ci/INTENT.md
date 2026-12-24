---
change: github-actions-ci
created: 2026-12-22
depends_on: []
issues: []
---

# Intent: CI no GitHub Actions

## Pedido original

> 4. Sem CI no GitHub: não há .github/, então os testes dependem de alguém rodar o script de release.

Pedido de 2026-12-22, depois do primeiro run do CI:

> o que da macos support precisa para que esses testes no ci passe, tire de la e coloque nessa change.!

## Problema

Os testes só rodam quando alguém publica pelo `scripts/release.sh`, na máquina dessa pessoa. Um push ou pull request quebrado não avisa ninguém, e as falhas do macOS passaram despercebidas.

## Objetivo

Todo push no `main` e todo pull request roda, no Linux e no macOS, as mesmas conferências do release.

## Fora de escopo

- Abrir o navegador e o Helix no macOS (change `macos-support`).
- Publicar versões pelo CI.
- Proteger o branch `main` (configuração do repositório, feita pelo dono).
- Testar contra versões futuras do Claude Code (change `mod-api-compat`).

## Critérios de sucesso

- Um pull request com um teste quebrado fica vermelho.
- `scripts/test-scripts.sh` termina com `✔ scripts ok` no bash 3.2 do macOS e continua passando no Linux.
- O CI não usa segredo nem login do Claude.
- O CI e o release rodam as mesmas conferências, a partir de um só lugar.

## Premissas e restrições

- Conferido no macOS: `claude plugin validate` e `claude plugin test` rodam sem login, com um HOME vazio. No Linux, o primeiro run do CI passou inteiro.
- Numa cópia do repositório, as correções dos scripts descritas no design zeraram as 32 falhas do macOS.
- Este clone aponta para um fork (`caiogouveia/ec-studio-claude`, de `eusener/ec-studio-claude`). O Actions já está ligado nele.
