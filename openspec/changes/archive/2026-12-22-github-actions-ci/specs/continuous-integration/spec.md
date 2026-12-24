## Purpose

Define a conferência automática do repositório do ec-studio no GitHub: quando ela roda, em que sistemas, o que verifica e o que ela não pode fazer.

## ADDED Requirements

### Requirement: Quando o CI roda
O CI SHALL rodar em todo push no `main`, em todo pull request e quando alguém o dispara à mão. Um push novo no mesmo pull request SHALL cancelar a execução anterior dele.

#### Scenario: Pull request com teste quebrado
- **WHEN** alguém abre um pull request em que um teste do mod falha
- **THEN** a execução termina com falha, e o log mostra o nome do teste

#### Scenario: Push seguido no pull request
- **WHEN** um segundo push chega ao pull request com a primeira execução em andamento
- **THEN** a primeira é cancelada, e só a segunda vai até o fim

### Requirement: Mesmas conferências do release
O CI SHALL rodar as mesmas conferências que o `scripts/release.sh` roda antes de subir a versão: validação do plugin, testes do mod, documentação e testes dos scripts. As duas listas MUST vir do mesmo lugar no repositório.

#### Scenario: Conferência nova
- **WHEN** uma conferência é acrescentada à lista
- **THEN** o release e o CI passam a rodá-la sem outra mudança

#### Scenario: Documentação desatualizada
- **WHEN** um push muda uma tecla do mapa sem atualizar o README do mod
- **THEN** o CI falha na conferência da documentação

### Requirement: Linux e macOS
O CI SHALL rodar todas as conferências no Linux e no macOS. A falha num sistema MUST NOT cancelar a execução no outro.

#### Scenario: Falha só no macOS
- **WHEN** um script usa um recurso que o bash 3.2 não tem
- **THEN** o job do macOS falha, o do Linux termina, e a execução fica com falha

### Requirement: Versão fixa do Claude Code
O CI SHALL usar a versão do Claude Code anotada no repositório, e não a mais recente. Mudar de versão MUST ser um commit.

#### Scenario: Versão nova publicada
- **WHEN** sai uma versão nova do Claude Code e um pull request sem relação com ela é aberto
- **THEN** o CI desse pull request usa a versão anotada

### Requirement: CI sem segredos nem escrita
O CI MUST rodar sem segredo do repositório, sem login do Claude e só com permissão de leitura do conteúdo. Ele MUST NOT criar commit, tag nem release.

#### Scenario: Pull request de um fork
- **WHEN** o pull request vem de um fork, sem acesso a segredos
- **THEN** todas as conferências rodam como num pull request do próprio repositório
