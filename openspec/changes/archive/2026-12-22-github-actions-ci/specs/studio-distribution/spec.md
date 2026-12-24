## ADDED Requirements

### Requirement: Scripts no macOS
Os scripts de `scripts/` SHALL rodar com o bash 3.2 e os utilitários que vêm no macOS, e também no Linux, com o mesmo resultado. O macOS MUST NOT exigir um bash mais novo nem o GNU coreutils.

#### Scenario: Teste dos scripts num Mac
- **WHEN** a pessoa roda `scripts/test-scripts.sh` num Mac só com o bash do sistema, `jq`, `git` e `python3`
- **THEN** todas as conferências passam e o script sai com 0

#### Scenario: Host com maiúsculas
- **WHEN** `scripts/forge-release.sh --where https://user@GitHub.com/Acme/App.git` roda no bash 3.2
- **THEN** o host sai como `github.com`, o caminho como `Acme/App` e o provedor como `github`
