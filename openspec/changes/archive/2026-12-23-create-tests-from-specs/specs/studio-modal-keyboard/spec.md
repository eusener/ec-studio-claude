# Spec Delta

## MODIFIED Requirements

### Requirement: Teclas da aba Testes
Em CODE, na aba Testes, SHALL valer `t` roda todos os testes, `a` roda os do arquivo do cursor, `x` roda só os que falharam na última execução, `c` roda todos com cobertura, `f` filtro, `e` Helix no arquivo do cursor, e `y` (ou `@`) envia ao agente a falha do cursor. Na sub-aba Specs, `n` põe no prompt o pedido dos testes que faltam na linha do cursor. `r` relê o histórico. `[` e `]` trocam a sub-aba, como nas abas Specs e Projeto. Em qualquer aba, a tecla `6` leva à aba Testes. Nenhuma dessas teclas pede dois toques, porque nenhuma apaga nada. A exceção é a primeira execução de um `qualidade/config.json` que o painel não gravou (spec `test-management`).

#### Scenario: t na aba Testes
- **WHEN** a pessoa tecla `t` em CODE na aba Testes, sem nenhuma execução em andamento
- **THEN** a suíte do projeto começa a rodar, sem pedir confirmação

#### Scenario: Tecla 6 no CODE
- **WHEN** a pessoa está em CODE na aba Git e tecla `6`
- **THEN** o painel passa à aba Testes e continua em CODE

#### Scenario: Teclas na ajuda
- **WHEN** a pessoa abre a ajuda (`0`) na aba Testes
- **THEN** a ajuda lista `t`, `a`, `x`, `c`, `n`, `f`, `e` e `y` como teclas da aba, e `l`, `r`, `[`, `]` e `6` nas teclas comuns, com as palavras da tabela de teclas

#### Scenario: n fora da sub-aba Specs
- **WHEN** a pessoa tecla `n` na sub-aba Execução, Cobertura ou Lentos
- **THEN** nada vai ao prompt, e a legenda dessas sub-abas não mostra `n`
