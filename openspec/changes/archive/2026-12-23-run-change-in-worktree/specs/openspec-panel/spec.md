# Spec Delta

## ADDED Requirements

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
