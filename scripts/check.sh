#!/usr/bin/env bash
# As conferências do ec-studio, num lugar só: o scripts/release.sh roda este
# antes de subir a versão, e o CI (.github/workflows/ci.yml) em cada push no
# main e em cada pull request. Para na primeira que falhar.
#
#   scripts/check.sh
#
# Precisa do claude, node, jq, git e python3. Não pede login do Claude.
set -euo pipefail

MOD=ec-studio
cd "$(dirname "$0")/.."
dir=mods/$MOD

echo "› validando $MOD"
claude plugin validate "$dir" > /dev/null || { claude plugin validate "$dir"; exit 1; }
echo "› testando $MOD"
claude plugin test "$dir"
echo "› conferindo a documentação"
node scripts/check-docs.mts
echo "› testando os scripts do plugin"
scripts/test-scripts.sh
