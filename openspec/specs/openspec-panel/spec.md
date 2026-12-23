# openspec-panel Specification

## Purpose

Aba Specs do ec-studio: acompanhar e conduzir as changes do OpenSpec do projeto. Cobre a lista de changes, o detalhe de cada uma, as dependências entre elas, as ações que pedem ao Claude as skills do fluxo e a ponte entre a change e o seu branch git.

## Requirements

### Requirement: Sub-abas da aba Specs
A aba Specs SHALL ter as sub-abas Changes, Detalhe, Docs, Deps e Issues, nessa ordem, trocadas por `[` / `]` ou pelo clique. A sub-aba usada por último é lembrada na sessão. Sem pasta `openspec/` no projeto, a aba diz isso e sugere `openspec init`. Só a sub-aba Issues continua disponível nesse caso.

#### Scenario: Projeto sem OpenSpec
- **WHEN** o projeto não tem `openspec/` e a pessoa abre a aba Specs
- **THEN** a aba sugere `openspec init`, e a sub-aba Issues continua acessível

### Requirement: Lista de changes
A sub-aba Changes SHALL listar as changes ativas, com a que está em execução primeiro (`●` verde e a atividade: `implementando`, `editando tasks.md`…). Cada linha mostra:
- a barra de tarefas;
- os chips `I P S D T` (verde pronto, amarelo pronto para escrever, vermelho bloqueado);
- o estado da revisão (`?N` perguntas abertas, `?✓` revisada);
- um cadeado quando depende de change não concluída;
- as issues vinculadas.

`f` filtra pelo nome.

#### Scenario: Change em execução
- **WHEN** o Claude está editando o tasks.md da change `add-export`
- **THEN** `add-export` aparece no topo com `●` e `editando tasks.md`

### Requirement: Atualização da aba Specs
A aba SHALL reler o estado do OpenSpec a cada 8 segundos, enquanto ela ou o Workbench estiverem visíveis, e logo depois de cada chamada de ferramenta que toca uma change. Duas leituras MUST NOT rodar ao mesmo tempo.

#### Scenario: Change criada pelo Claude
- **WHEN** o Claude cria a change `fix-login` pela skill `openspec-propose`
- **THEN** `fix-login` aparece na lista logo depois da chamada de ferramenta que criou a pasta

### Requirement: Detalhe da change
A sub-aba Detalhe SHALL mostrar, da change selecionada:
- o objetivo do INTENT.md;
- as dependências;
- as issues vinculadas;
- o branch `feat/<change>`, se existir;
- a barra de progresso;
- os artefatos com as suas dependências (`tasks ⇐ specs, design`);
- a revisão, com as perguntas abertas;
- as tarefas, com as seções concluídas recolhidas.

#### Scenario: Change revisada com perguntas abertas
- **WHEN** o REVIEW.md da change tem 2 perguntas abertas
- **THEN** o Detalhe mostra a seção de revisão com as 2 perguntas

### Requirement: Dependências
A sub-aba Deps SHALL mostrar, para cada change:
- o que ela espera (`⇐`, com o estado: arquivada, em andamento ou não encontrada);
- o que ela bloqueia (`⇒`).

Mostra também a ordem sugerida de execução, com aviso de ciclo, as capabilities tocadas por mais de uma change e o grafo de artefatos da change selecionada.

#### Scenario: Ciclo
- **WHEN** a change `a` depende de `b` e `b` depende de `a`
- **THEN** a sub-aba Deps avisa o ciclo entre `a` e `b`

### Requirement: Executar change
A ação `executar` (`x`) SHALL pedir ao Claude, como pedido da pessoa, a skill `openspec-apply-change` para a change selecionada. Se ela depende de uma change ainda não concluída, a ação MUST pedir dois toques.

#### Scenario: Executar com dependência pendente
- **WHEN** a change depende de outra ainda ativa e a pessoa tecla `x`
- **THEN** o rótulo vira `executar? x de novo`, e só o segundo `x` pede a skill

### Requirement: Executar change em outra worktree
A ação `executar em worktree` (`w`) SHALL aparecer logo depois de `executar`, em Changes e em Detalhe. Ela abre uma nova sessão do Claude Code na worktree do branch `feat/<change>`, com o pedido da skill `openspec-apply-change` para a change selecionada. A sessão atual MUST NOT receber pedido nem trocar de branch ou de pasta.

#### Scenario: Primeira execução
- **WHEN** a pessoa tecla `w` na change `add-export`, sem dependência pendente e sem worktree dela
- **THEN** a worktree `<repositório>-feat-add-export` é criada ao lado da principal, no branch `feat/add-export`
- **THEN** uma nova sessão abre nela com o pedido para implementar `add-export`, e um aviso diz que a sessão foi pedida, com o caminho da worktree

#### Scenario: Botão ao lado de executar
- **WHEN** uma change está selecionada em Changes ou em Detalhe
- **THEN** a linha de ações mostra `executar em worktree` entre `executar` e `revisar`

#### Scenario: Pasta sem git
- **WHEN** a pessoa tecla `w` numa pasta que não é repositório git
- **THEN** um aviso diz isso, e nada é criado

### Requirement: Base e reaproveitamento da worktree da change
Um branch `feat/<change>` novo SHALL sair do último commit do branch atual. Se o branch já existe, a worktree SHALL usá-lo como está. Se a worktree dele já existe, ela SHALL ser reaproveitada depois de dois toques. Se o branch está aberto na worktree principal ou na da sessão atual, a ação MUST avisar e não abrir sessão.

#### Scenario: Worktree já existe
- **WHEN** a worktree de `feat/add-export` existe e a pessoa tecla `w`
- **THEN** o rótulo vira `executar em worktree? w de novo`, e um aviso diz que ela já existe, que pode haver uma sessão nela e, se for o caso, que os artefatos diferem dos locais
- **THEN** só o segundo `w` abre uma sessão nela, sem criar outra worktree

#### Scenario: Branch aberto na pasta atual
- **WHEN** a sessão atual está no branch `feat/add-export` e a pessoa tecla `w`
- **THEN** um aviso diz onde o branch está aberto, e nada é criado

#### Scenario: Branch aberto na worktree principal
- **WHEN** a sessão atual está em outra worktree, a principal está em `feat/add-export` e a pessoa tecla `w`
- **THEN** um aviso diz que o branch está aberto na principal, e nenhuma sessão abre

#### Scenario: Base do branch novo
- **WHEN** a pasta atual está em `develop`, com mudanças locais sem commit, e `feat/add-export` não existe
- **THEN** `feat/add-export` aponta para o último commit de `develop`
- **THEN** a pasta atual continua em `develop`, com as mesmas mudanças

#### Scenario: Git recusa a worktree
- **WHEN** a pasta `<repositório>-feat-add-export` já existe e não é uma worktree
- **THEN** um aviso mostra a primeira linha do erro do git, e nenhuma sessão abre

#### Scenario: Pasta da worktree apagada à mão
- **WHEN** o git ainda lista a worktree da change, mas a pasta dela não existe
- **THEN** um aviso sugere `git worktree prune`, e nenhuma sessão abre

### Requirement: Artefatos da change na worktree
A ação SHALL levar para a worktree a pasta da change como está no disco, sem commit, quando o branch acabou de ser criado, quando a worktree não tem a pasta ou quando uma cópia anterior não terminou. Nos outros casos MUST NOT alterar a pasta que está na worktree. O original MUST continuar intacto.

#### Scenario: Change nunca commitada
- **WHEN** a pasta de `add-export` não está em nenhum commit e a pessoa tecla `w`
- **THEN** a worktree recebe uma cópia dela, e a original continua na pasta atual
- **THEN** nenhum commit é criado

#### Scenario: Edição local depois do commit
- **WHEN** a change foi commitada, o `design.md` tem edição local sem commit e o branch `feat/add-export` é criado agora
- **THEN** a worktree recebe o `design.md` com a edição local

#### Scenario: Progresso preservado
- **WHEN** a worktree já tem a pasta da change, com tarefas marcadas, e a pessoa executa de novo com dois toques
- **THEN** o `tasks.md` da worktree não muda, e o aviso diz que os artefatos de lá foram mantidos

#### Scenario: Cópia interrompida
- **WHEN** a cópia falha ou é interrompida no meio, e a pessoa executa de novo
- **THEN** a pasta da change na worktree é substituída por uma cópia completa da local antes de a sessão abrir
- **THEN** a pasta que estava na worktree é guardada, e o aviso mostra onde

### Requirement: Artefatos conferidos antes da sessão
A sessão MUST NOT abrir se a pasta da change não existe mais na origem, se o `openspec` não encontra a change na worktree, ou se um branch que já existia, aberto agora numa worktree nova, traz artefatos diferentes dos locais. Em cada caso um aviso SHALL dizer o motivo e, se a worktree existe, o caminho dela.

#### Scenario: Pasta da change apagada da origem
- **WHEN** a change ainda aparece no painel, mas a pasta dela foi apagada do disco, e a pessoa tecla `w`
- **THEN** um aviso diz que a pasta não existe, e nenhuma worktree é criada

#### Scenario: Branch antigo com artefatos diferentes
- **WHEN** `feat/add-export` já existe sem worktree, com um `design.md` diferente do local, e a pessoa tecla `w`
- **THEN** a worktree é criada, os artefatos do branch não mudam, e um aviso diz que eles diferem dos locais, sem abrir sessão
- **THEN** o próximo `w` segue a regra da worktree existente, com dois toques, e abre com os artefatos do branch

#### Scenario: Change fora do repositório
- **WHEN** a change vive num store do OpenSpec fora do repositório e o `openspec` a encontra a partir da worktree
- **THEN** nada é copiado, e a sessão abre na worktree usando os artefatos do store

#### Scenario: Change não encontrada na worktree
- **WHEN** a preparação termina e o `openspec` não encontra a change na worktree
- **THEN** um aviso diz isso e mostra o caminho da worktree, e nenhuma sessão abre

### Requirement: Onde a sessão da worktree abre
Dentro do herdr, a sessão SHALL abrir num painel à direita, sem tirar o foco do atual. Fora dele, SHALL abrir numa janela do terminal padrão, que MUST continuar aberta quando a sessão atual termina. Se o comando que abre o painel ou a janela falhar, um aviso SHALL dizer o motivo e o caminho da worktree, que fica no disco.

#### Scenario: Fora do herdr
- **WHEN** a pessoa tecla `w` fora do herdr e depois encerra a sessão atual
- **THEN** a janela com a sessão da worktree continua aberta

#### Scenario: Claude ou terminal ausente
- **WHEN** o comando `claude`, ou um terminal que aceite abrir numa pasta, não é encontrado
- **THEN** um aviso diz o que falta, e nenhuma worktree é criada

#### Scenario: Falha ao abrir o painel
- **WHEN** a worktree foi criada e o herdr recusa o painel
- **THEN** um aviso mostra o erro e o caminho da worktree, e um novo `w` a reaproveita

### Requirement: Fim da execução na worktree
O pedido entregue à sessão da worktree SHALL mandar parar para revisão ao concluir as tarefas, sem commit, push, PR nem merge.

#### Scenario: Texto do pedido
- **WHEN** a sessão da worktree abre para `add-export`
- **THEN** o pedido cita a skill `openspec-apply-change`, a change `add-export` e a ordem de não fazer commit, push, PR nem merge

### Requirement: Revisar, reconciliar e arquivar
As ações `revisar` (`v`), `reconciliar` (`s`) e `arquivar` (`z`) SHALL pedir ao Claude as skills `ec-studio:review`, `openspec-update-change` (citando os arquivos editados) e `openspec-archive-change`. Arquivar MUST pedir dois toques.

#### Scenario: Arquivar
- **WHEN** a pessoa tecla `z` duas vezes na change `add-export`
- **THEN** o Claude recebe o pedido da skill `openspec-archive-change` para `add-export`

### Requirement: Nova change e validação
A ação `nova change` (`n`) SHALL abrir um campo cujo texto vai para a skill `openspec-propose`. A ação `validar` (`y`) SHALL rodar `openspec validate` na change e mostrar o resultado num aviso.

#### Scenario: Validar com erro
- **WHEN** a pessoa tecla `y` numa change com requisito sem cenário
- **THEN** um aviso mostra a primeira falha da validação

### Requirement: Ponte entre change e branch
A tecla `b` SHALL trocar para o branch `feat/<change>` da change selecionada, criando-o a partir do branch atual quando não existir. Com mudanças não commitadas que impeçam a troca, o painel MUST avisar e não trocar.

#### Scenario: Branch inexistente
- **WHEN** a pessoa tecla `b` na change `add-export`, e `feat/add-export` não existe
- **THEN** o branch `feat/add-export` é criado a partir do atual, e o painel troca para ele

#### Scenario: Árvore suja impede a troca
- **WHEN** a troca para `feat/add-export` sobrescreveria mudanças locais
- **THEN** o painel avisa com a primeira linha do erro do git e continua no branch atual

### Requirement: Falhas do CLI openspec
Quando o `openspec` falha, a aba SHALL distinguir três causas, cada uma com a ação sugerida:
- CLI não encontrado (com o comando de instalação);
- `openspec list` com erro (com a primeira linha);
- pasta sem OpenSpec.

#### Scenario: openspec list com erro
- **WHEN** `openspec list --json` sai com erro
- **THEN** a aba mostra a primeira linha do stderr e a sugestão de rodar `openspec doctor`
