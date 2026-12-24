#!/usr/bin/env bash
# Testa install-keybindings.sh e update.sh --migrate num HOME temporário,
# com um `claude` falso no PATH (o estado dele fica em arquivos), e roda os
# testes do manual.py da skill manual-tecnico e do qualidade.py da skill
# qualidade. O scripts/release.sh roda este antes de subir a versão.
set -euo pipefail

root=$(cd "$(dirname "$0")/.." && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
fails=0
ok() { echo "  ✔ $1"; }
no() { echo "  ✘ $1"; fails=$((fails + 1)); }
check() { if eval "$2"; then ok "$1"; else no "$1"; fi; }

mkdir -p "$work/bin"
cat > "$work/bin/claude" <<'FAKE'
#!/usr/bin/env bash
# claude falso: plugins e marketplaces em $FAKE_STATE; FAKE_FAIL=<passo> falha nele.
set -euo pipefail
s=$FAKE_STATE
touch "$s/plugins" "$s/markets"
echo "$*" >> "$s/calls"
list() { jq -R -s --arg k "$2" 'split("\n") | map(select(. != "") | {($k): .})' "$s/$1"; }
fail() { [ "${FAKE_FAIL:-}" = "$1" ] && { echo "falha simulada: $1" >&2; exit 1; } || true; }
case "$*" in
  "plugin list --json") list plugins id ;;
  "plugin marketplace list --json") list markets name ;;
  "plugin marketplace add "*) fail market-add; echo ec-studio >> "$s/markets" ;;
  "plugin marketplace remove "*) fail market-remove; grep -vx "$4" "$s/markets" > "$s/m" || true; mv "$s/m" "$s/markets" ;;
  "plugin install "*) fail install; echo "$3" >> "$s/plugins" ;;
  "plugin uninstall "*) fail uninstall; grep -vx "$3" "$s/plugins" > "$s/p" || true; mv "$s/p" "$s/plugins" ;;
  *) ;;
esac
FAKE
chmod +x "$work/bin/claude"

fresh() {
  rm -rf "$work/home" "$work/state"
  mkdir -p "$work/home/.claude" "$work/state"
  printf 'ec-ide@ec-ide\nec-spec@ec-spec\n' > "$work/state/plugins"
  printf 'ec-ide\nec-spec\n' > "$work/state/markets"
  cat > "$work/home/.claude/keybindings.json" <<'JSON'
{"bindings":[{"context":"Global","bindings":{"ctrl+x 0":"diff:previousSource","ctrl+x 5":"settings:periodDay","ctrl+x 7":"settings:sortByTokens","ctrl+x 8":"modelPicker:decreaseEffort","ctrl+x 9":"chat:stash"}}]}
JSON
}
run() { env -u CLAUDE_CONFIG_DIR HOME="$work/home" PATH="$work/bin:$PATH" FAKE_STATE="$work/state" "$@"; }
kb=$work/home/.claude/keybindings.json
# count: as linhas da entrada; o wc do macOS alinha o número com espaços.
count() { wc -l | tr -d ' '; }
baks() { find "$work/home/.claude" -name 'keybindings.json.*.bak' | count; }

echo "migração completa"
fresh
run "$root/scripts/update.sh" --migrate > "$work/out" 2>&1
check "ec-studio instalado, antigos fora" '[ "$(cat "$work/state/plugins")" = "ec-studio@ec-studio" ]'
check "só o marketplace ec-studio" '[ "$(cat "$work/state/markets")" = "ec-studio" ]'
check "instalou antes de desinstalar" '[ "$(grep -n "plugin install" "$work/state/calls" | cut -d: -f1)" -lt "$(grep -n "plugin uninstall" "$work/state/calls" | head -1 | cut -d: -f1)" ]'
check "atalhos 0 a 7 do ec-studio" '[ "$(jq -c "[.bindings[0].bindings | keys[] | select(test(\"ctrl\\\\+x [0-7]\"))] | length" "$kb")" = 8 ]'
check "ctrl+x 7 do ec-spec trocado pelo Workbench, 8 podado" '[ "$(jq -r ".bindings[0].bindings[\"ctrl+x 7\"] // \"-\"" "$kb")$(jq -r ".bindings[0].bindings[\"ctrl+x 8\"] // \"-\"" "$kb")" = "settings:periodWeek-" ]'
check "ctrl+x 9 personalizado mantido, com aviso" '[ "$(jq -r ".bindings[0].bindings[\"ctrl+x 9\"]" "$kb")" = chat:stash ] && grep -q "ctrl+x 9 faz chat:stash" "$work/out"'
check "um .bak" '[ "$(baks)" = 1 ]'

echo "segunda execução"
before=$(sha1sum "$kb")
: > "$work/state/calls"
run "$root/scripts/update.sh" --migrate > "$work/out" 2>&1
check "nada instalado nem desinstalado" '! grep -qE "install|uninstall|add|remove" "$work/state/calls"'
check "keybindings.json igual, sem .bak novo" '[ "$before" = "$(sha1sum "$kb")" ] && [ "$(baks)" = 1 ]'

echo "falha na instalação"
fresh
before=$(sha1sum "$kb")
if run env FAKE_FAIL=install "$root/scripts/update.sh" --migrate > "$work/out" 2>&1; then no "saiu com erro"; else ok "saiu com erro"; fi
check "antigos continuam instalados" 'grep -qx ec-ide@ec-ide "$work/state/plugins" && grep -qx ec-spec@ec-spec "$work/state/plugins"'
check "keybindings.json intacto, sem .bak" '[ "$before" = "$(sha1sum "$kb")" ] && [ "$(baks)" = 0 ]'

# ── install-keybindings.sh: os cenários de "Instalação dos atalhos" ──
# A base tem os atalhos 0 a 5 do ec-studio; cada caso acrescenta o 6 e o 7.
kbfile() {
  rm -rf "$work/home"
  mkdir -p "$work/home/.claude"
  jq -c --argjson add "$1" '.bindings[0].bindings |= (with_entries(select(.key | test("ctrl\\+x [0-5]"))) + $add)' \
    "$root/mods/ec-studio/keybindings.example.json" > "$kb"
}
keys67() { jq -r '.bindings[0].bindings | "\(.["ctrl+x 6"] // "-") \(.["ctrl+x 7"] // "-")"' "$kb"; }
install() { run "$root/scripts/install-keybindings.sh" "$@" > "$work/out" 2>&1; }

echo "tecla ocupada"
kbfile '{"ctrl+x 6":"chat:stash"}'
install
check "ctrl+x 6 mantido, com aviso" '[ "$(keys67)" = "chat:stash settings:periodWeek" ] && grep -q "ctrl+x 6 já faz chat:stash; mantido" "$work/out"'

echo "atalho antigo do Workbench"
kbfile '{"ctrl+x 6":"settings:periodWeek"}'
install
check "6 na aba Testes, 7 no Workbench, com .bak" '[ "$(keys67)" = "settings:sortByTokens settings:periodWeek" ] && [ "$(baks)" = 1 ]'
check "diz o que mudou" 'grep -q "ctrl+x 6 agora abre a aba Testes; o Workbench passou para ctrl+x 7" "$work/out"'

echo "segunda execução"
before=$(sha1sum "$kb")
install
check "nada muda, sem .bak novo" '[ "$before" = "$(sha1sum "$kb")" ] && [ "$(baks)" = 1 ] && grep -q "nada mudou" "$work/out"'

echo "ctrl+x 7 do ec-spec"
kbfile '{"ctrl+x 6":"settings:periodWeek","ctrl+x 7":"settings:sortByTokens"}'
before=$(sha1sum "$kb")
install
check "6 e 7 intactos, sem .bak" '[ "$(keys67)" = "settings:periodWeek settings:sortByTokens" ] && [ "$before" = "$(sha1sum "$kb")" ] && [ "$(baks)" = 0 ]'
check "avisa e sugere --prune, uma vez" '[ "$(grep -c "ctrl+x 7" "$work/out")" = 1 ] && grep -q "rode com --prune" "$work/out"'

echo "ctrl+x 7 do ec-spec com --prune"
install --prune --yes
check "ec-spec fora, 6 na aba Testes, 7 no Workbench" '[ "$(keys67)" = "settings:sortByTokens settings:periodWeek" ] && [ "$(baks)" = 1 ]'

echo "ctrl+x 7 ocupado por outra coisa"
kbfile '{"ctrl+x 6":"settings:periodWeek","ctrl+x 7":"chat:stash"}'
install --prune --yes
check "6 e 7 intactos" '[ "$(keys67)" = "settings:periodWeek chat:stash" ] && [ "$(baks)" = 0 ]'
check "a mensagem da spec" 'grep -q "ctrl+x 7 está ocupado: o Workbench continua em ctrl+x 6 e a aba Testes fica sem atalho do prompt; libere ctrl+x 7 e rode de novo" "$work/out"'

echo "ec-spec depois da migração"
kbfile '{"ctrl+x 6":"settings:sortByTokens","ctrl+x 7":"settings:sortByTokens"}'
install
check "7 intacto, avisa e sugere --prune" '[ "$(keys67)" = "settings:sortByTokens settings:sortByTokens" ] && grep -q "ctrl+x 7 já faz settings:sortByTokens; mantido.*--prune" "$work/out" && [ "$(baks)" = 0 ]'

echo "manual.py (skill manual-tecnico)"
manual_tests=$root/mods/ec-studio/skills/manual-tecnico/tests
if ! command -v python3 > /dev/null; then
  no "python3 ausente: os testes do manual não rodaram"
elif python3 -m unittest discover -s "$manual_tests" -t "$manual_tests" > "$work/out" 2>&1; then
  ok "$(grep -E '^Ran [0-9]+ tests' "$work/out")"
else
  cat "$work/out"
  no "testes do manual.py"
fi

echo "qualidade.py (skill qualidade)"
qualidade_tests=$root/mods/ec-studio/skills/qualidade/tests
if ! command -v python3 > /dev/null; then
  no "python3 ausente: os testes do qualidade.py não rodaram"
elif python3 -m unittest discover -s "$qualidade_tests" -t "$qualidade_tests" > "$work/out" 2>&1; then
  ok "$(grep -E '^Ran [0-9]+ tests' "$work/out")"
else
  cat "$work/out"
  no "testes do qualidade.py"
fi

echo "descarte de arquivo novo com o git de verdade (change discard-intent-to-add)"
# Os mesmos comandos que o x da aba Git roda (hooks/git.ts, discardChange).
g=$work/ita
rm -rf "$g" && mkdir -p "$g"
ita() { git -C "$g" "$@"; }
# O que o mod roda leva --literal-pathspecs (hooks/git.ts, git(); change git-literal-pathspecs).
lit() { git -C "$g" --literal-pathspecs "$@"; }
ita init -q && ita -c user.name=t -c user.email=t@t commit -q --allow-empty -m i
printf 'em stage\n' > "$g/s.txt" && ita add s.txt
staged_before=$(ita diff --cached)
printf 'conteudo\n' > "$g/zerado.txt" && ita add -N zerado.txt
lit restore --worktree -- zerado.txt
check "o defeito: restore num ' A' deixa 0 byte" '[ -e "$g/zerado.txt" ] && [ ! -s "$g/zerado.txt" ]'
lit rm -q -f -- zerado.txt
printf 'conteudo\n' > "$g/novo.txt" && ita add -N novo.txt
check "arquivo marcado com git add -N aparece como ' A'" '[ "$(ita status --porcelain=v1 -- novo.txt)" = " A novo.txt" ]'
lit rm -q -f -- novo.txt
check "arquivo marcado com git add -N: rm -f o apaga e tira do índice" '[ ! -e "$g/novo.txt" ] && [ -z "$(ita status --porcelain=v1 -- novo.txt)" ]'
check "o stage de outro arquivo não muda" '[ "$(ita diff --cached)" = "$staged_before" ]'
ita -c user.name=t -c user.email=t@t commit -q -m s
printf 'antigo\n' > "$g/antigo.txt" && ita add antigo.txt && ita -c user.name=t -c user.email=t@t commit -q -m a
mv "$g/antigo.txt" "$g/movido.txt" && ita add -N movido.txt
check "renomeação marcada com git add -N aparece como ' R'" 'ita status --porcelain=v1 | grep -qx " R antigo.txt -> movido.txt"'
lit rm -q -f -- movido.txt
check "renomeação marcada com git add -N: o novo apagado, o antigo como ' D'" '[ ! -e "$g/movido.txt" ] && [ "$(ita status --porcelain=v1)" = " D antigo.txt" ]'

echo "caminhos literais com o git de verdade (change git-literal-pathspecs)"
# Os mesmos argv que os testes de mods/ec-studio/tests/modal.test.tsx fixam
# ("Descartar arquivo com colchetes no nome" e seguintes): mantenha os dois iguais.
g=$work/literal
rm -rf "$g" && mkdir -p "$g"
ita init -q
printf 'v\n' > "$g/a1.txt" && printf 'w\n' > "$g/xy.ts" && printf 'z\n' > "$g/x*.ts"
ita add a1.txt xy.ts 'x*.ts' && ita -c user.name=t -c user.email=t@t commit -q -m i
printf 'edit\n' >> "$g/a1.txt"
printf 'n\n' > "$g/a[0-9].txt" && lit add -N -- 'a[0-9].txt'
lit rm -q -f -- 'a[0-9].txt'
check "descartar a[0-9].txt de git add -N apaga só ele" '[ ! -e "$g/a[0-9].txt" ] && [ "$(tail -n1 "$g/a1.txt")" = edit ] && [ "$(ita status --porcelain=v1)" = " M a1.txt" ]'
printf 'n\n' > "$g/a[0-9].txt" && lit add -- 'a[0-9].txt' && ita -c user.name=t -c user.email=t@t commit -q -m b
printf 'mudou\n' >> "$g/a[0-9].txt"
lit restore --worktree -- 'a[0-9].txt'
check "descartar a[0-9].txt rastreado restaura só ele" '[ "$(cat "$g/a[0-9].txt")" = n ] && [ "$(tail -n1 "$g/a1.txt")" = edit ] && [ "$(ita status --porcelain=v1)" = " M a1.txt" ]'
printf 'mx\n' >> "$g/x*.ts" && printf 'my\n' >> "$g/xy.ts"
lit add -- 'x*.ts'
check "stage de x*.ts põe só ele em stage" '[ "$(ita diff --cached --name-only)" = "x*.ts" ]'
lit restore --staged -- .
lit add -- .
check "add -- . ainda põe tudo em stage" '[ "$(ita diff --cached --name-only | count)" = 3 ]'
lit restore --staged -- .
printf 'novo\nduas\n' > "$g/b[1].txt"
check "diff --no-index conta as linhas de b[1].txt" '[ "$(lit diff --no-index --numstat -- /dev/null "b[1].txt" | cut -f1,2)" = "$(printf "2\t0")" ]'

echo "executar em worktree com o git de verdade (change run-change-in-worktree)"
if ! command -v node > /dev/null; then
  no "node ausente: check-apply-tree.mts não rodou"
elif node "$root/scripts/check-apply-tree.mts" > "$work/out" 2>&1; then
  ok "$(tail -n 1 "$work/out")"
else
  cat "$work/out"
  no "check-apply-tree.mts"
fi

echo "página de release no provedor do origin (change git-providers, scripts/forge-release.sh)"
# gh, glab e tea falsos: gravam o argv (um por linha, com printf %q) em
# $FORGE_CALLS. FAKE_EXISTS=1 diz que a release já existe; FAKE_GLAB_HOSTS e
# FAKE_TEA_URL dão os logins de cada um. Sem rede e sem push de verdade.
fb=$work/forge-bin
mkdir -p "$fb"
for cli in gh glab tea; do
  cat > "$fb/$cli" <<FAKE
#!/usr/bin/env bash
printf '%q ' $cli "\$@" >> "\$FORGE_CALLS"; echo >> "\$FORGE_CALLS"
case "\$*" in
  "auth status"*) for h in \${FAKE_GLAB_HOSTS:-}; do echo "  ✓ Logged in to \$h as pessoa (keyring)" >&2; done ;;
  "login list -o json") [ -n "\${FAKE_TEA_URL:-}" ] && echo "[{\"name\":\"empresa\",\"url\":\"\$FAKE_TEA_URL\",\"user\":\"pessoa\"}]" || echo "[]" ;;
  "release view"*) [ "\${FAKE_EXISTS:-}" = 1 ] ;;
  api*releases/tags*) [ "\${FAKE_EXISTS:-}" = 1 ] && echo "HTTP/1.1 200 OK" >&2 || echo "HTTP/1.1 404 Not Found" >&2 ;;
esac
FAKE
  chmod +x "$fb/$cli"
done
fr=$work/forge-repo
rm -rf "$fr" && mkdir -p "$fr/mods/ec-studio" && git -C "$fr" init -q
fc() { git -C "$fr" -c user.name=t -c user.email=t@t "$@"; }
echo 1 > "$fr/mods/ec-studio/a" && fc add -A && fc commit -q -m "feat: primeira" && fc tag ec-studio-v0.1.0
echo 1 > "$fr/fora" && fc add -A && fc commit -q -m "docs: fora do mod"
echo 2 > "$fr/mods/ec-studio/a" && fc add -A && fc commit -q -m "fix: segunda" && fc tag ec-studio-v0.2.0
fc remote add origin git@github.com:acme/app.git
# frel [VAR=valor...] -- <tag> [<anterior>]: roda o passo no repositório de teste; a saída em $work/frel.out.
frel() {
  : > "$work/forge-calls"
  local vars=() rc=0
  while [ "$1" != -- ]; do vars+=("$1"); shift; done
  shift
  (cd "$fr" && env PATH="$fb:$PATH" FORGE_CALLS="$work/forge-calls" ${vars[@]+"${vars[@]}"} "$root/scripts/forge-release.sh" "$@" > "$work/frel.out" 2>&1) || rc=$?
  echo $rc > "$work/frel.rc"
}
frel_ok() { frel "$@"; [ "$(cat "$work/frel.rc")" = 0 ] || no "o passo saiu com $(cat "$work/frel.rc"): $(head -n 2 "$work/frel.out")"; }
created() { grep -E "release(s)? create" "$work/forge-calls" || true; }
notes2=$(printf '%q' $'- fix: segunda')
frel_ok -- ec-studio-v0.2.0 ec-studio-v0.1.0
check "GitHub: gh release create com título e notas desde a tag anterior" \
  '[ "$(created)" = "gh release create ec-studio-v0.2.0 -R acme/app --verify-tag --title ec-studio\ v0.2.0 --notes $notes2 " ]'
fc remote set-url origin git@gitlab.com:acme/web/app.git
frel_ok -- ec-studio-v0.2.0 ec-studio-v0.1.0
check "GitLab: glab release create no projeto com subgrupo, sem atualizar uma existente" \
  '[ "$(created)" = "glab release create ec-studio-v0.2.0 -R gitlab.com/acme/web/app --name ec-studio\ v0.2.0 --notes $notes2 --no-update " ]'
fc remote set-url origin https://git.empresa.com/acme/app.git
frel_ok FAKE_TEA_URL=https://git.empresa.com -- ec-studio-v0.2.0 ec-studio-v0.1.0
check "Gitea com login no tea: tea releases create com o login do host" \
  '[ "$(created)" = "tea releases create --login empresa --repo acme/app --tag ec-studio-v0.2.0 --title ec-studio\ v0.2.0 --note $notes2 " ]'
frel_ok FAKE_TEA_URL=https://git.empresa.com -- ec-studio-v0.2.0
check "primeira release (sem tag anterior): as notas trazem todos os commits do mod" \
  '[ "$(created)" = "tea releases create --login empresa --repo acme/app --tag ec-studio-v0.2.0 --title ec-studio\ v0.2.0 --note $(printf "%q" $'"'"'- fix: segunda\n- feat: primeira'"'"') " ]'
frel_ok FAKE_TEA_URL=https://git.empresa.com FAKE_GLAB_HOSTS=git.empresa.com -- ec-studio-v0.2.0 ec-studio-v0.1.0
check "host com login nos dois CLIs e sem EC_FORGE: avisa, sugere EC_FORGE e sai com 0" \
  '[ -z "$(created)" ] && grep -q "não sei o tipo de git.empresa.com" "$work/frel.out" && grep -q "EC_FORGE=gitlab" "$work/frel.out"'
frel_ok FAKE_TEA_URL=https://git.empresa.com FAKE_GLAB_HOSTS=git.empresa.com EC_FORGE=gitea -- ec-studio-v0.2.0 ec-studio-v0.1.0
check "EC_FORGE=gitea num host próprio: a página sai pelo tea" '[ "$(created | cut -d" " -f1-3)" = "tea releases create" ]'
frel_ok FAKE_EXISTS=1 FAKE_TEA_URL=https://git.empresa.com -- ec-studio-v0.2.0 ec-studio-v0.1.0
check "release já existente: avisa, não cria e sai com 0" '[ -z "$(created)" ] && grep -q "já existe" "$work/frel.out"'
mkdir -p "$work/no-tea" && cp "$fb/gh" "$fb/glab" "$work/no-tea/"
: > "$work/forge-calls"
rc=0
(cd "$fr" && env PATH="$work/no-tea:/usr/bin:/bin" FORGE_CALLS="$work/forge-calls" EC_FORGE=gitea "$root/scripts/forge-release.sh" ec-studio-v0.2.0 ec-studio-v0.1.0 > "$work/frel.out" 2>&1) || rc=$?
check "Gitea sem o tea instalado: avisa que falta o tea, mostra o comando e sai com 0" \
  '[ $rc = 0 ] && [ -z "$(created)" ] && grep -q "falta o tea" "$work/frel.out" && grep -q "para criar à mão" "$work/frel.out"'
fc remote set-url origin http://localhost:3000/acme/app.git
frel_ok EC_FORGE=gitea -- ec-studio-v0.2.0 ec-studio-v0.1.0
check "Gitea por http sem login no tea: a sugestão usa http://, como o remoto" 'grep -q "tea login add --url http://localhost:3000 " "$work/frel.out"'
fc remote set-url origin https://code.acme.dev/x/y.git
frel_ok -- ec-studio-v0.2.0 ec-studio-v0.1.0
check "host desconhecido sem login nenhum: avisa e sai com 0" '[ -z "$(created)" ] && grep -q "não sei o tipo de code.acme.dev" "$work/frel.out"'
hosts_bad=0
while IFS=$'\t' read -r url host path kind; do
  case $url in '#'* | '') continue ;; esac
  got=$(PATH="$fb:$PATH" FORGE_CALLS=/dev/null "$root/scripts/forge-release.sh" --where "$url")
  [ "$got" = "$(printf '%s\t%s\t%s' "$host" "$path" "$kind")" ] || { echo "    $url → $got"; hosts_bad=$((hosts_bad + 1)); }
done < "$root/mods/ec-studio/tests/fixtures/forge/hosts.tsv"
check "a detecção do script acerta cada caso de tests/fixtures/forge/hosts.tsv" '[ $hosts_bad = 0 ]'

echo "fixtures dos provedores (change git-providers)"
check "tests/fixtures/forge/fixtures.ts em dia com os *.json (rode bundle.py depois de gravar)" 'python3 -I "$root/mods/ec-studio/tests/fixtures/forge/bundle.py" --check'
check "nenhuma fixture traz um token nem um id longo do GitLab (scrub-gitlab.py --check)" 'python3 -I "$root/mods/ec-studio/tests/fixtures/forge/scrub-gitlab.py" --check'
# No GitHub Actions o usuário é "runner", palavra que as fixtures de CI têm: lá
# vale só a pasta pessoal; o resto é conferido em quem grava as fixtures.
personal=(-e "/home/")
if [ "${GITHUB_ACTIONS:-}" != true ]; then
  personal+=(-e "$(id -un)" -e "$(hostname)" -e "$(env -u XDG_CONFIG_HOME git config user.name || echo /home/)")
fi
check "nenhuma fixture traz um dado pessoal (o usuário, o nome do git e o nome desta máquina, uma pasta pessoal)" '! grep -rIl "${personal[@]}" "$root/mods/ec-studio/tests/fixtures/forge" --include="*.json" --include="*.ts" --include="*.tsv" > /dev/null'

[ "$fails" -eq 0 ] && echo "✔ scripts ok" || { echo "✘ $fails falha(s)"; exit 1; }
