# Proposal

## Why

A sub-aba Specs da aba Testes mostra os cenários sem teste, mas não ajuda a criá-los. Pedir à mão também falha: fora do `cargo`, um teste com o prefixo ou o grupo normal do runner (`test_…`, `it …`, `Grupo > …`) não liga ao cenário, e dois domínios com um cenário de mesmo nome contam o mesmo teste.

## What Changes

- `n` e um botão `criar testes`, na linha de uma spec ou change, põem no prompt o pedido dos testes que faltam, sem enviar.
- Com a spec aberta, cada cenário sem teste vira uma linha do cursor, e `n` pede só o teste dele. A lista deixa de ser cortada na doca.
- O pedido traz o nome e o lugar de cada teste no runner do projeto, manda escrever só testes e relatar as divergências.
- A ligação passa a aceitar a forma normal do nome em cada runner: sem o prefixo (`test_`, `it`) e sem o grupo.
- **BREAKING**: um cenário com o mesmo nome em mais de um domínio só conta com um teste que cite o domínio. Um teste com o nome certo e sem o domínio aparece como tal.
- README, ajuda e skill `qualidade` atualizados.

## Capabilities

### New Capabilities

Nenhuma.

### Modified Capabilities

- `test-management`: pedido de testes novos, cursor nos cenários sem teste e regra de ligação entre teste e domínio.
- `studio-modal-keyboard`: tecla `n` na aba Testes.

## Impact

- `mods/ec-studio/skills/qualidade/scripts/qualidade.py` (regra de ligação, dados dos cenários, título no Jest) e `SKILL.md`.
- `mods/ec-studio/hooks/tests/` (linhas, tecla, botão e um módulo novo com o texto do pedido), `hooks/tabs.ts` e `types/index.d.ts`.
- Testes dos dois lados, `README.md` e `scripts/check-docs.mts`.
- Nenhum pacote novo. `qualidade/execucoes/` ganha um campo opcional, só no Jest; o histórico existente continua válido.
