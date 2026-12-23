---
change: create-tests-from-specs
---

# Revisão elephant-goldfish

## Rodada 1 · 2026-12-23

- [x] **[bloqueante]** (design.md D1) O que cada runner compara, e em que ordem se corta, reduz e tira o prefixo? E um cenário que contém o separador ou começa com `test`?
  - Elephant: Quatro passos em ordem; o corte é no texto original, todo trecho até o fim vale, e as formas com e sem prefixo valem. `design.md` (D1), task 1.2.
- [x] **[bloqueante]** (design.md D2 e D5) O nome pedido liga em todos os runners? Como se escreve o domínio, inclusive `proxy-http` e `identity/user-auth`, e onde ele entra?
  - Elephant: O script calcula nome e lugar de cada teste, e um teste de ida e volta confere cada runner. O domínio aninhado precisa aparecer inteiro. `design.md` (D2, D5), spec (cenário "Nome pedido liga ao cenário"), task 1.4.
- [x] **[importante]** (design.md D2) Qual trecho sai quando várias formas ligam? O grupo cita o domínio? E se o `arquivo` for absoluto ou faltar?
  - Elephant: Vale a forma mais curta; o grupo e o módulo citam. O caminho gravado é relativo à raiz, e um de fora dela é ignorado. `design.md` (D2), task 1.3.
- [x] **[importante]** (design.md D2) Em qual domínio conta um teste que cita dois, ou que cita só um maior que não tem o cenário?
  - Elephant: O nome vale antes do arquivo; dois no mesmo lugar contam nos dois; o trecho de `proxy_http` nunca cita `proxy`. `design.md` (D2), spec (dois cenários).
- [x] **[importante]** (design.md D2) Um rascunho de change pode baixar a contagem de uma spec principal?
  - Elephant: Não mais: só specs principais contam para uma principal. `design.md` (D2, Risks), spec (cenário "Rascunho de change"), `INTENT.md`.
- [x] **[importante]** (design.md D3) O que é `sem_dominio` quando o teste cita o outro domínio?
  - Elephant: Falso: só vale para um teste que não cita nenhum dos repetidos. `design.md` (D2), task 1.5.
- [x] **[importante]** (design.md D5) Qual é o texto do pedido para repetidos, change, um cenário e sem execução completa?
  - Elephant: Modelo completo e variações escritos. `design.md` (D6), task 2.2.
- [x] **[importante]** (design.md D5) O que o pedido faz com um teste que já existe sem o domínio, ou que serve a dois domínios?
  - Elephant: O pedido marca o cenário; um teste só dele é renomeado, e um compartilhado fica, com um novo por cenário. `design.md` (D6), spec.
- [x] **[importante]** (spec test-management) A forma sem o grupo vale em pytest e PHPUnit?
  - Elephant: Neles a classe não vem no nome gravado, então não há grupo a tirar. `design.md` (D1).
- [x] **[importante]** (design.md D5) E nomes com aspas, `@` ou controle, texto já digitado, ou falha ao preencher o prompt?
  - Elephant: Os nomes são limpos; o texto entra no cursor sem apagar nada; a falha avisa, como hoje. `design.md` (D6), spec (cenário "Nome de cenário com arroba").
- [x] **[importante]** (spec test-management) E sem config, sem runner, com runner trocado, com filtro, sem execução completa ou durante uma execução?
  - Elephant: Cada caso decidido: runner detectado; sem runner não há sub-abas; o filtro não reduz o pedido; os outros funcionam igual. `design.md` (Context, D4, D5, D6), spec.
- [x] **[importante]** (tasks.md 2) Onde se testa a tecla numa change e no Workbench?
  - Elephant: Casos listados na task 2.3.
- [x] **[importante]** (tasks.md 4.3) Qual é o painel anterior, quais projetos, e os ganhos?
  - Elephant: Tag 0.13.0, dois projetos nomeados, e um critério também para os ganhos. Task 4.3.
- [x] **[menor]** (tasks.md 4.2) Quem envia o pedido no ponta a ponta, e se o nome sair errado?
  - Elephant: Quem implementa, numa sessão real; nome errado corrige o texto do pedido. Task 4.2.
- [x] **[menor]** (design.md D1) No `cargo`, o título inteiro vale ou não?
  - Elephant: Não vale. Spec, `design.md` (D1) e task 1.2 agora dizem o mesmo.
- [x] **[menor]** (spec test-management) O que a doca mostra com a spec fechada, e o aviso serve a uma spec sem cenários?
  - Elephant: `<m> com teste sem o domínio` embaixo da spec do cursor; o aviso virou `nenhum cenário sem teste`. `design.md` (D4).

## Rodada 2 · 2026-12-23

Sem bloqueantes.

- [x] **[importante]** (design.md D2) Os domínios procurados incluem os que só uma change ativa cria?
  - Elephant: Não na linha de uma spec principal: só as principais. `design.md` (D2).
- [x] **[importante]** (tasks.md 4.3) A perda de um teste que cita só o outro domínio é aceita?
  - Elephant: Sim, é a regra. Critério corrigido na task 4.3.
- [x] **[importante]** (design.md D2) E quando o teste não tem `arquivo`?
  - Elephant: Só o nome pode citar; o limite está nos riscos. `design.md` (D2, Risks).
- [x] **[importante]** (tasks.md 1.4) De onde vem o formato real do Pest, do PHPUnit e do `claude plugin test` com grupo?
  - Elephant: De uma captura real, que corrige a tabela se for preciso. Task 1.4.
- [x] **[menor]** (design.md D6) Apagar o `@` entre letras mantém a ligação?
  - Elephant: Não manteria: agora ele vira espaço. `design.md` (D6), task 1.4.
- [x] **[menor]** (tasks.md 2.3) Onde se testa o texto já digitado e a falha ao preencher?
  - Elephant: Task 2.3.
- [x] **[menor]** (spec test-management) O requisito excetua o cenário só de pontuação?
  - Elephant: Agora sim. Spec, requisito "Conteúdo do pedido de testes".
