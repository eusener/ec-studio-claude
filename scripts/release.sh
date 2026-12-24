#!/usr/bin/env bash
# Publica uma nova versão do ec-studio: valida, testa, confere a documentação,
# sobe a versão, commita, cria a tag ec-studio-v<versão>, envia ao origin,
# atualiza a cópia instalada nesta máquina e cria a página de release no
# provedor do origin (scripts/forge-release.sh: GitHub, GitLab, Gitea/Forgejo).
#
#   scripts/release.sh [patch|minor|major] [-m "mensagem do commit"]
#
# Só no branch main. Se a validação, os testes (do mod e dos scripts) ou a
# documentação falharem, o script para antes de tocar no plugin.json.
set -euo pipefail

MARKETPLACE=ec-studio
MOD=ec-studio
root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"

bump=patch message=""
while [ $# -gt 0 ]; do
  case "$1" in
    patch | minor | major) bump=$1 ;;
    -m) message=${2:?"-m pede a mensagem"}; shift ;;
    -h | --help) sed -n '2,10p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "Argumento desconhecido: $1" >&2; exit 1 ;;
  esac
  shift
done

dir=mods/$MOD
manifest=$dir/.claude-plugin/plugin.json
[ -f "$manifest" ] || { echo "Não achei $manifest" >&2; exit 1; }
command -v jq > /dev/null || { echo "Precisa do jq." >&2; exit 1; }

[ "$(git branch --show-current)" = main ] || { echo "Publique a partir do branch main." >&2; exit 1; }
# Publica com mudança não commitada no mod, ou com o mod já commitado quando
# ele ainda não tem tag ou mudou desde a última tag.
last_tag=$(git tag -l "$MOD-v*" --sort=-v:refname | head -n 1)
if [ -z "$(git status --porcelain -- "$dir")" ]; then
  if [ -n "$last_tag" ] && [ -z "$(git log --oneline "$last_tag..HEAD" -- "$dir")" ]; then
    echo "Nada mudou em $dir desde $last_tag: nada a publicar." >&2
    exit 1
  fi
fi

# As mesmas conferências do CI: param aqui, antes de tocar na versão.
scripts/check.sh

old=$(jq -r .version "$manifest")
IFS=. read -r major minor patch <<< "$old"
case $bump in
  major) major=$((major + 1)) minor=0 patch=0 ;;
  minor) minor=$((minor + 1)) patch=0 ;;
  patch) patch=$((patch + 1)) ;;
esac
new=$major.$minor.$patch
tmp=$(mktemp)
jq --arg v "$new" '.version = $v' "$manifest" > "$tmp" && mv "$tmp" "$manifest"

git add -- "$dir"
git commit -q -m "${message:-chore($MOD): versão $new}"
git tag "$MOD-v$new"
echo "› enviando $MOD $old → $new"
git push -q origin main "$MOD-v$new"

# A página de release vem por último e nunca derruba o script: a tag já está
# no remoto, e repetir o release subiria a versão de novo (change git-providers, D7).
release_page() {
  echo "› criando a página de release"
  scripts/forge-release.sh "$MOD-v$new" "$last_tag" || echo "⚠ a página de release falhou; a tag $MOD-v$new está publicada" >&2
}

if ! claude plugin marketplace list --json | jq -e --arg m "$MARKETPLACE" '.[] | select(.name == $m)' > /dev/null; then
  echo "✔ $MOD $new publicado. O marketplace $MARKETPLACE não está adicionado nesta máquina; para instalar:"
  echo "  claude plugin marketplace add eusener/ec-studio-claude"
  echo "  claude plugin install $MOD@$MARKETPLACE"
  release_page
  exit 0
fi
echo "› atualizando a cópia instalada"
claude plugin marketplace update "$MARKETPLACE" > /dev/null
claude plugin update "$MOD@$MARKETPLACE"
echo "✔ $MOD $new publicado. Reinicie o Claude Code (ou rode /reload-plugins) para usar."
release_page
