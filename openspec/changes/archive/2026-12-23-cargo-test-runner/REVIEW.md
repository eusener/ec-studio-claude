---
change: cargo-test-runner
---

# Revisão elephant-goldfish

## Rodada 1 · 2026-12-23

- [x] **[bloqueante]** (design D5) Como `a` e `x` garantem os doctests e os testes novos, se a execução usada como fonte pode ser um `x` ou um `c`?
  - Elephant: não garantiam. O histórico agora só informa pacote e alvo; `a` num arquivo de lib sempre inclui os doctests, e o filtro é o módulo, que pega testes novos. O `x` continua olhando só a execução mais recente, que é a regra atual, e isso ficou escrito. Atualizados: `design.md` (D5, Risks), `spec.md` (cenário "a depois de uma execução com cobertura"), `tasks.md` (4.1, 7.1).
- [x] **[bloqueante]** (design D3) O que aparece quando o cargo sai com erro, há blocos e nenhuma falha é reconhecida (`-q`, outra versão)?
  - Elephant: viraria sucesso. Entra a falha geral `(o cargo saiu com erro)`. Medido: `-q` esconde as linhas `Running` e cai em `sem resultado`. Atualizados: `design.md` (D3, itens 8 e 9), `spec.md` (cenário "Erro do cargo não reconhecido"), `tasks.md` (3.1).
- [x] **[importante]** (design D3) Um teste imprime `FAILED` e outro aborta em seguida: onde aparece o aborto?
  - Elephant: sumia. Medido: a linha `test result:` não sai nesse caso, e a ausência dela agora gera a falha sintética. Atualizados: `design.md` (D3, item 7), `spec.md`, `tasks.md` (1.1, 3.1).
- [x] **[importante]** (design D6) Uma falha que não é de teste também vira falha no `c`?
  - Elephant: sim. Medido: com `--ignore-run-fail` o código de saída é 0, mas as linhas `error: test failed` e `error: N targets failed` aparecem. Atualizados: `design.md` (Context, D3 item 8), `tasks.md` (`cargo-cobertura.txt`).
- [x] **[importante]** (design D6) `c` pode instalar o `llvm-tools` se a pessoa já tem `CARGO_LLVM_COV_SETUP`, ou com outra versão do `cargo-llvm-cov`?
  - Elephant: com `yes`, sim. O script agora força `no`. Só a 0.9.4 foi conferida; o risco com outras versões ficou declarado. Atualizados: `design.md` (D6, Risks), `tasks.md` (5.2, 7.1).
- [x] **[importante]** (design D5) O que aparece quando o filtro não acha um teste pedido?
  - Elephant: sairia `0 testes` com sucesso. Entra uma conferência depois de rodar, com aviso. Atualizados: `design.md` (D5), `spec.md` (cenário "Teste pedido que não existe mais"), `tasks.md` (4.1).
- [x] **[importante]** (design D3) stdout e stderr são lidos num fluxo só, em ordem?
  - Elephant: sim, o `rodar_processo` já usa `stderr=STDOUT`, e a ordem foi vista nas medições. Atualizado: `design.md` (D3).
- [x] **[importante]** (design D2, D5) E se o `comando` já traz `--exclude`, `-p`, `--lib` ou `--test`?
  - Elephant: `a` e `x` tiram todos os argumentos que escolhem pacote ou alvo, e mantêm os demais. Atualizados: `design.md` (D2, D5), `tasks.md` (4.1).
- [x] **[importante]** (design D5) Qual o argv de `a` com sintéticas, vários módulos ou pacotes, e na raiz do crate?
  - Elephant: a tabela de `a` foi refeita com esses casos. Atualizado: `design.md` (D5).
- [x] **[importante]** (design D3) E um erro de compilação em um só pacote, ou o tempo esgotado no meio de um alvo?
  - Elephant: medido: um pacote que não compila impede todos de rodar, e o resultado é `sem resultado`. Com o tempo esgotado valem os testes lidos, sem falha sintética. Atualizados: `design.md` (Context, D3 item 10), `tasks.md` (3.1).
- [x] **[importante]** (tasks 1.1) De onde vem o toolchain temporário, e o que fazer sem rede ou rustup?
  - Elephant: os comandos estão na tarefa; sem rede ou rustup, parar e avisar. Atualizado: `tasks.md` (1.1).
- [x] **[importante]** (tasks 1.1, 3.1) Quais fixtures trazem cada caso, e de onde vêm os arquivos que D4 procura no disco?
  - Elephant: os casos foram distribuídos entre fixtures reais e textos derivados, e os fontes do workspace também são guardados. Atualizado: `tasks.md` (1.1, 3.1).
- [x] **[importante]** (tasks 5.1, 5.2, 7.1) O que prova que a falha aparece depois do `c` e que nada é instalado?
  - Elephant: testes nas tarefas 5.1 e 5.2, e a 7.1 compara os componentes do rustup antes e depois. Atualizado: `tasks.md`.
- [x] **[importante]** (spec "Só os que falharam no cargo") "Só esses 2 testes rodam" é falso com homônimos, e nada verifica os que rodam a mais.
  - Elephant: o cenário agora exclui homônimos, e a 7.1 confere os que rodaram a mais. Atualizados: `spec.md`, `tasks.md` (7.1).
- [x] **[menor]** (tasks 6.2) Como distinguir "sem tempo" de "sem testes" na sub-aba Lentos?
  - Elephant: com o campo novo `lentos_sem_tempo` do `painel`. Atualizados: `design.md` (D8), `tasks.md` (6.2), `proposal.md` (Impact).
- [x] **[menor]** (design D3) Sem as linhas JSON, como ficam os arquivos de mesmo nome?
  - Elephant: é uma leitura degradada, declarada no design; os testes repetidos recebem um sufixo. Atualizado: `design.md` (D3, D4).
- [x] **[menor]** (tasks 6.3, 7.2) Qual o critério do README, e de que pasta rodam os scripts?
  - Elephant: mais textos conferidos pelo `check-docs`, e os comandos rodam na raiz do repositório. Atualizado: `tasks.md`.
- [x] **[menor]** (tasks 7.1) A verificação real não deveria incluir `a` com doctests depois de um `c`, e o arquivo e a mensagem das falhas?
  - Elephant: sim, incluídos. Atualizado: `tasks.md` (7.1).

## Rodada 2 · 2026-12-23

- [x] **[importante]** (spec "Rodar os testes", design D5) Um homônimo ou `outro_calc::` que roda a mais exige o aviso?
  - Elephant: não. A spec agora tem essa exceção, igual à do design. Atualizados: `spec.md`, `design.md` (D5), `tasks.md` (7.1).
- [x] **[importante]** (tasks 6.3) Que tarefa põe no README a versão testada do `cargo-llvm-cov`?
  - Elephant: faltava. Atualizado: `tasks.md` (6.3).
- [x] **[importante]** (design D5) O que verifica o aviso de `a` sem nenhum teste encontrado?
  - Elephant: entrou o cenário "Arquivo sem testes". Atualizados: `spec.md`, `tasks.md` (4.1).
- [x] **[importante]** (spec "Testes lentos") Uma execução sem testes, ou só com pulados, mostra a mensagem de falta de tempo?
  - Elephant: não. A spec agora diz "rodou testes e nenhum deles tem tempo". Atualizado: `spec.md`.
- [x] **[menor]** (design D3) Em que arquivo entra a falha sintética?
  - Elephant: no arquivo principal do alvo; nos doctests, no da lib. Atualizado: `design.md` (D3).
