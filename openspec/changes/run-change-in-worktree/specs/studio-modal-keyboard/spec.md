# Spec Delta

## MODIFIED Requirements

### Requirement: Teclas da aba Specs
Em CODE, na aba Specs, SHALL valer `x` executar, `w` executar em worktree, `v` revisar, `y` validar, `z` arquivar, `b` branch da change, `n` nova change, `s` reconciliar, `f` filtro, `e` Helix e `i` editar. Na sub-aba Issues valem `n` change da issue, `o` abrir, `c` comentar, `x` fechar, `f` filtro e `l` change vinculada.

#### Scenario: n na sub-aba Issues
- **WHEN** a pessoa tecla `n` na sub-aba Issues com o cursor numa issue
- **THEN** a ação é criar a change a partir da issue, não abrir o campo de nova change

#### Scenario: w na aba Specs
- **WHEN** a pessoa tecla `w` com uma change selecionada em Changes ou Detalhe
- **THEN** a ação é executar a change em outra worktree

### Requirement: Confirmação de dois toques
As ações destrutivas ou que escrevem fora da máquina SHALL exigir um segundo toque da mesma tecla. O primeiro troca o rótulo para `<ação>? <tecla> de novo`. Qualquer outra tecla, ou 5 segundos sem toque, cancela. A lista das ações está nos cenários e nas specs de cada aba.

#### Scenario: Ações com dois toques
- **WHEN** a pessoa aciona descartar (`x`), abortar, remover worktree ou arquivar (`z`), deletar branch (`d`), executar com dependência pendente (`x`), executar em worktree com dependência pendente ou worktree já existente (`w`), publicar comentário (`c`), fechar issue (`x`), criar change de issue vinculada (`n`), ou merge, `nosso` e `deles` pelo cursor (`l`)
- **THEN** o primeiro toque só troca o rótulo, e só o segundo executa

#### Scenario: Confirmação cancelada
- **WHEN** a pessoa tecla `d` numa branch e depois `j`
- **THEN** a branch não é deletada, e o rótulo volta ao normal
