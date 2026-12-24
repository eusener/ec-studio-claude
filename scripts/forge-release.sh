#!/usr/bin/env bash
# Cria a página de release de uma tag já publicada no provedor do `origin`
# (change git-providers, design D7): `gh` no GitHub, `glab` no GitLab, `tea`
# no Gitea e no Forgejo. O scripts/release.sh chama este depois do push.
#
#   scripts/forge-release.sh <tag> [<tag-anterior>]
#   scripts/forge-release.sh --where <url>     # só a detecção: host, caminho e provedor
#
# O provedor sai do host do `origin`: github.com e gitlab.com pelo nome; outro
# host pela variável EC_FORGE (gitlab ou gitea), se definida, e senão pelo
# login em só um dos CLIs (glab auth status, tea login list). As notas são os
# assuntos dos commits que mexeram em mods/ec-studio desde a tag anterior.
#
# Qualquer falha deste passo (provedor desconhecido, CLI ausente, release já
# existente, erro do CLI) vira aviso com o comando para criar a página à mão,
# e o script sai com 0: a tag já está no remoto.
set -uo pipefail
shopt -s extglob

MOD=ec-studio
DIR=mods/$MOD

# Os scripts rodam no bash 3.2 do macOS: nada de ${x,,} nem de `case` com `x)` dentro de $( ).
lower() { printf %s "$1" | tr A-Z a-z; }

# where <url>: imprime "host<TAB>caminho<TAB>ssh|web", com a normalização do
# painel (forge/detect.ts): minúsculas, sem usuário, porta só no HTTP(S) e
# quando não é a padrão, sem `.git` no fim. Nada para um caminho local.
where() {
  local url=$1 scheme host port path
  if [[ $url =~ ^(https?|ssh|git)://([^@/]*@)?([^/:]+)(:([0-9]+))?/(.+)$ ]]; then
    scheme=${BASH_REMATCH[1]} host=${BASH_REMATCH[3]} port=${BASH_REMATCH[5]} path=${BASH_REMATCH[6]}
    scheme=$(lower "$scheme")
    if [[ $scheme == http* && -n $port && ! ( $scheme == https && $port == 443 ) && ! ( $scheme == http && $port == 80 ) ]]; then
      host=$host:$port
    fi
    [[ $scheme == http* ]] && kind=web || kind=ssh
  elif [[ $url =~ ^([^@/]+@)?([^/:]+):([^/].*)$ ]]; then
    host=${BASH_REMATCH[2]} path=${BASH_REMATCH[3]} kind=ssh
  else
    return 1
  fi
  host=$(lower "$host")
  path=${path%%+(/)}; path=${path%.git}; path=${path%.GIT}; path=${path##+(/)}
  printf '%s\t%s\t%s\n' "$host" "$path" "$kind"
}

# same_host <host-do-login> <host> <ssh|web>: o mesmo host; pelo SSH, o mesmo nome sem a porta web.
same_host() { [ "$1" = "$2" ] || { [ "$3" = ssh ] && [ "${1%%:*}" = "$2" ]; }; }

# kind_of <host> <ssh|web>: github, gitlab, gitea, ou nada (desconhecido).
kind_of() {
  local host=$1 how=$2 in_glab=0 in_tea=0 h
  case $host in github.com) echo github; return ;; gitlab.com) echo gitlab; return ;; esac
  case ${EC_FORGE:-} in gitlab | gitea) echo "$EC_FORGE"; return ;; esac
  for h in $(glab auth status 2>&1 | sed -n 's/.*Logged in to \([^ ]*\) as .*/\1/p' | tr 'A-Z' 'a-z'); do
    same_host "$h" "$host" "$how" && in_glab=1
  done
  while IFS=$'\t' read -r h _; do
    [ -n "$h" ] && same_host "$h" "$host" "$how" && in_tea=1
  done < <(tea_logins)
  [ $in_glab = 1 ] && [ $in_tea = 0 ] && echo gitlab
  [ $in_glab = 0 ] && [ $in_tea = 1 ] && echo gitea
  return 0
}

# tea_logins: "host<TAB>nome<TAB>caminho" de cada login do tea.
tea_logins() {
  local url name
  tea login list -o json 2> /dev/null | jq -r '.[] | [.url, .name] | @tsv' 2> /dev/null | while IFS=$'\t' read -r url name; do
    local w h p
    w=$(where "${url%/}/x") || continue
    IFS=$'\t' read -r h p _ <<< "$w"
    printf '%s\t%s\t%s\n' "$h" "$name" "${p%x}"
  done
}

# tea api sai com 0 em qualquer resposta HTTP: vale o status, no stderr.
tea_release_exists() { tea api -l "$1" -i "/repos/$2/releases/tags/$3" 2>&1 > /dev/null | head -n 1 | grep -q ' 200 '; }

if [ "${1:-}" = --where ]; then
  w=$(where "${2:?"--where pede a URL"}") || { echo "?"; exit 0; }
  IFS=$'\t' read -r host path how <<< "$w"
  k=$(EC_FORGE='' kind_of "$host" "$how" | head -n 1)
  printf '%s\t%s\t%s\n' "$host" "$path" "${k:-?}"
  exit 0
fi

tag=${1:?"uso: forge-release.sh <tag> [<tag-anterior>]"}
prev=${2:-}
version=${tag#"$MOD-v"}
title="$MOD v$version"
notes=$(git log --format='- %s' ${prev:+"$prev.."}"$tag" -- "$DIR")
[ -n "$notes" ] || notes="- (nenhum commit em $DIR)"

warn() { echo "⚠ página de release não criada: $1" >&2; [ -n "${2:-}" ] && echo "  para criar à mão: $2" >&2; exit 0; }

url=$(git remote get-url origin 2> /dev/null) || warn "o repositório não tem remoto origin"
w=$(where "$url") || warn "o origin ($url) não é de um provedor"
IFS=$'\t' read -r host path how <<< "$w"
kind=$(kind_of "$host" "$how" | head -n 1)
case $kind in github) cli=gh ;; gitlab) cli=glab ;; gitea) cli=tea ;; *) cli="" ;; esac
[ -z "$kind" ] || command -v "$cli" > /dev/null || warn "falta o $cli para o $host" "instale o $cli e rode: $0 $tag $prev"

case $kind in
  github)
    cmd=(gh release create "$tag" -R "$path" --verify-tag --title "$title" --notes "$notes")
    exists=(gh release view "$tag" -R "$path")
    ;;
  gitlab)
    cmd=(glab release create "$tag" -R "$host/$path" --name "$title" --notes "$notes" --no-update)
    exists=(glab release view "$tag" -R "$host/$path")
    ;;
  gitea)
    login=$(tea_logins | while IFS=$'\t' read -r h n p; do same_host "$h" "$host" "$how" && { printf '%s\t%s\n' "$n" "$p"; break; }; done)
    IFS=$'\t' read -r login prefix <<< "$login"
    repo=$path
    [ -n "${prefix%/}" ] && repo=${path#"${prefix%/}/"}
    [ -n "$login" ] || warn "o tea não tem login em $host" "tea login add --url $(case $url in (http://*) echo http ;; (*) echo https ;; esac)://$host && $0 $tag $prev"
    cmd=(tea releases create --login "$login" --repo "$repo" --tag "$tag" --title "$title" --note "$notes")
    exists=(tea_release_exists "$login" "$repo" "$tag")
    ;;
  *)
    warn "não sei o tipo de $host" "EC_FORGE=gitlab $0 $tag $prev   (ou EC_FORGE=gitea)"
    ;;
esac

manual=$(printf '%q ' "${cmd[@]}")
if "${exists[@]}" > /dev/null 2>&1; then
  echo "⚠ a release $tag já existe no $host: nada mudou." >&2
  exit 0
fi
if out=$("${cmd[@]}" 2>&1); then
  echo "✔ página de release $tag criada no $host pelo ${cmd[0]}"
else
  warn "o ${cmd[0]} falhou: $(printf '%s\n' "$out" | grep -v '^\s*$' | grep -v '^\s*ERROR\s*$' | head -n 1)" "$manual"
fi
