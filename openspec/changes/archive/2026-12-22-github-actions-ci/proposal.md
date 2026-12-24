## Why

O repositório não tem CI: os testes só rodam quando alguém publica pelo `scripts/release.sh`, numa máquina só. Um pull request quebrado não é percebido, e as 32 falhas dos scripts no macOS nunca apareceram.

## What Changes

- Um workflow do GitHub Actions roda em cada push no `main`, em cada pull request e sob demanda, no Linux e no macOS.
- As conferências do release (validação, testes do mod, documentação e scripts) saem do `scripts/release.sh` para um `scripts/check.sh`, usado pelo release e pelo CI.
- O CI instala uma versão fixa do Claude Code, anotada no repositório.
- A checagem de dados pessoais das fixtures deixa de acusar o usuário `runner` do GitHub, que coincide com uma palavra das fixtures de CI.
- `scripts/forge-release.sh` e `scripts/test-scripts.sh` passam a funcionar no bash 3.2 e com os utilitários BSD do macOS.
- Os dois testes do `manual.py` que falhavam no macOS comparam caminhos reais, para `/var` e `/private/var` serem o mesmo lugar.
- Dois testes longos do mod ganham um limite de 30 s, por causa do runner do macOS.
- O README ganha uma seção sobre o CI.

## Capabilities

### New Capabilities

- `continuous-integration`: quando o CI roda, em que sistemas, o que confere e com quais permissões.

### Modified Capabilities

- `studio-distribution`: requisito novo, "Scripts no macOS". O que o `scripts/release.sh` confere e a ordem dos passos não mudam.

## Impact

- Novos: `.github/workflows/ci.yml`, `.github/claude-code-version` e `scripts/check.sh`.
- `scripts/release.sh` (chama o `check.sh`), `scripts/test-scripts.sh` (checagem de dados pessoais e macOS), `scripts/forge-release.sh` e `README.md`.
- `mods/ec-studio/tests/spec.test.tsx` e `mods/ec-studio/skills/manual-tecnico/tests/test_manual.py`. O `manual.py` não muda.
- Dependências do CI: `actions/checkout`, `actions/setup-node` e o instalador oficial do Claude Code.
