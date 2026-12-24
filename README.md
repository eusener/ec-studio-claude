# ec-studio

[![Vídeo de lançamento do ec-studio](media/lancamento/lancamento.gif)](https://github.com/eusener/ec-studio-claude/releases/download/ec-studio-v0.5.0/ec-studio-lancamento.mp4)

**Vídeo de lançamento** (45 s, sem som acima): [assistir com som ou baixar o MP4](https://github.com/eusener/ec-studio-claude/releases/download/ec-studio-v0.5.0/ec-studio-lancamento.mp4), anexado à [release 0.5.0](https://github.com/eusener/ec-studio-claude/releases/tag/ec-studio-v0.5.0). A versão mais recente está em [Releases](https://github.com/eusener/ec-studio-claude/releases/latest).

Um mod do Claude Code, em `mods/ec-studio/`: uma IDE agêntica num painel lateral, com arquivos, diffs, git e worktrees, CI, alertas de segurança do GitHub, OpenSpec ligado às issues, o projeto e os testes, e um Workbench em tela cheia. Substitui o `ec-ide` e o `ec-spec`. A referência completa, tecla por tecla, está em [mods/ec-studio/README.md](mods/ec-studio/README.md).

## Funcionalidades

O painel tem seis abas, e cada uma abre também no Workbench, em duas colunas na janela toda.

| Aba | O que faz |
| --- | --- |
| **1 Arquivos** | Navega o projeto com o estado git de cada arquivo, filtra pelo nome, mostra o preview numerado, abre no Helix e põe `@<caminho>` no prompt. |
| **2 Diffs** | Lista as mudanças com `+N -M`, mostra o diff colorido e põe no prompt um pedido de revisão do arquivo. |
| **3 Git** | Stage, commit com mensagem gerada por IA (Conventional Commits, pt-BR), push, pull e fetch, clone, stash, branches, merge e rebase com previsão de conflitos, cherry-pick, resolução de conflitos com o agente, revert, amend, histórico e blame, tags, upstream, limpeza de branches mescladas e worktrees. |
| **3 Git › CI** | O CI do commit no GitHub Actions, GitLab ou Gitea/Forgejo: runs, jobs, log, mandar a falha ao agente, rodar de novo, cancelar, disparo manual com inputs, histórico, artefatos, workflows, cache e aviso quando um run termina. |
| **3 Git › Segurança** | Os alertas abertos do Dependabot, code scanning e secret scanning do GitHub, agrupados por pacote, regra ou tipo de segredo, com detalhe, resumo no rótulo e `n` para criar a change de correção com o agente de segurança `ec-studio:security`; o valor de um segredo nunca aparece. |
| **4 Specs** | As changes do OpenSpec com tarefas, artefatos, revisão e dependências, nas sub-abas Changes, Detalhe, Docs, Deps e Issues. As issues do GitHub, GitLab, Gitea ou Forgejo aparecem agrupadas por urgência e se ligam às changes. |
| **5 Projeto** | O resumo do projeto (stack, branch, últimos commits) e o Manual Técnico em `manual_tecnico/`, com os problemas por urgência e a criação das issues deles. |
| **6 Testes** | Roda a suíte do projeto e mostra a execução, as falhas, a cobertura por arquivo, os testes lentos e instáveis e quais cenários do OpenSpec têm teste. |

O plugin traz também:

- as skills `ec-studio:intent` e `ec-studio:review` (revisão elephant-goldfish de uma change, com o agente `ec-studio:goldfish`), `ec-studio:manual-tecnico` e `ec-studio:qualidade`;
- o agente `ec-studio:security`, que analisa no código os alertas de segurança antes da change de correção;
- os comandos `/ec-studio` (abre ou fecha o painel), `/ec-workbench` ou `/ec-wb` (Workbench) e `/ec-projeto` (resumo do projeto no chat);
- a página de release no provedor do `origin` ao publicar.

## Atalhos

Do prompt, com os atalhos instalados (veja [Instalar](#instalar)):

| Atalho | Faz |
| --- | --- |
| `ctrl+x 0` | abre o painel e dá o teclado a ele (modo CODE) |
| `ctrl+x 1` a `ctrl+x 6` | Arquivos, Diffs, Git, Specs, Projeto, Testes |
| `ctrl+x 7` | abre ou fecha o Workbench |

Com o painel no teclado (CODE), as teclas no estilo vim:

| Tecla | Faz |
| --- | --- |
| `j` / `k` | desce / sobe o cursor |
| `l` / `h` | aciona a linha / volta um nível |
| `g` | primeira linha; na primeira, a última |
| `1`–`6` | troca de aba |
| `[` / `]` | sub-aba anterior / seguinte |
| `.` | Workbench |
| `-` | recolhe o painel |
| `r` | atualiza |
| `0` | ajuda com as teclas que valem onde o cursor está |
| `esc` | devolve o teclado ao prompt |

Ações destrutivas, ou que escrevem fora da máquina, pedem a mesma tecla duas vezes. As teclas de cada aba estão em [Teclado](mods/ec-studio/README.md#teclado).

## Requisitos

- `git`, `hx` (Helix) e uma Nerd Font no terminal; `herdr` para abrir o Helix num pane.
- `openspec` para a aba Specs.
- `gh`, `glab` ou `tea`, já logados, para as issues e o CI do provedor; os alertas de segurança pedem o `gh` com acesso de leitura a eles (`gh auth refresh -s security_events` quando faltar).
- `python3` 3.9 ou mais novo para o Manual e a aba Testes, e `xdg-open` para abrir o manual.
- `jq` para o script de atalhos.

## Instalar

Pelo shell:

```
claude plugin marketplace add eusener/ec-studio-claude
claude plugin install ec-studio@ec-studio
```

No prompt de uma sessão, é o mesmo com `/plugin`. Escolha o escopo `user` para valer em todos os projetos.

Os atalhos `ctrl+x 0` a `7` vêm do script, que os junta ao `~/.claude/keybindings.json` sem apagar os que já estão lá. Clone o repositório e rode:

```
git clone https://github.com/eusener/ec-studio-claude
cd ec-studio-claude
scripts/install-keybindings.sh
```

Se uma tecla já faz outra coisa, o script avisa e mantém a sua. Antes de gravar, ele guarda uma cópia `keybindings.json.<data-hora>.bak`; sem nada a mudar, não grava. Quem preferir pode copiar à mão os acordes de [`keybindings.example.json`](mods/ec-studio/keybindings.example.json).

Quem já usava o ec-studio tinha o Workbench em `ctrl+x 6`, que agora é da aba Testes. O script migra: com `ctrl+x 7` livre, liga `ctrl+x 6` à aba Testes e `ctrl+x 7` ao Workbench, e diz o que mudou. Se `ctrl+x 7` ainda for o atalho antigo do ec-spec, rode com `--prune`.

Depois de instalar, abra uma sessão e digite `/ec-studio`, ou use `ctrl+x 0`. Num terminal com 144 colunas ou mais, o painel abre sozinho.

## Migrar do ec-ide e do ec-spec

```
scripts/update.sh --migrate
```

O script segue esta ordem, conferindo o estado antes de cada passo. Rodar de novo não muda nada.

1. Adiciona o marketplace `eusener/ec-studio-claude` e instala o `ec-studio@ec-studio`. Se falhar, ele para aqui, e os mods antigos e os atalhos ficam como estavam.
2. Desinstala o `ec-ide@ec-ide` e o `ec-spec@ec-spec` e remove os dois marketplaces.
3. Tira os atalhos que eram só dos mods antigos (o `ctrl+x 7`, `8` e `9` deles), migra o `ctrl+x 6` do Workbench e junta os do ec-studio (`ctrl+x 0` a `7`), numa gravação só, com `install-keybindings.sh --prune --yes`. Um atalho antigo que você mudou para outra ação fica, com aviso.

Depois da migração, troque as referências `ec-spec:*` por `ec-studio:*` nos seus prompts, CLAUDE.md e configurações: as skills agora são `ec-studio:intent` e `ec-studio:review`, e o agente é `ec-studio:goldfish`.

Enquanto o ec-ide ou o ec-spec seguem instalados ao lado do ec-studio, a sessão mostra um aviso uma vez. Ele diz que os mesmos acordes abrem os dois painéis e que as extensões das skills `openspec-*` saem duplicadas.

Para podar os atalhos sem migrar:

```
scripts/install-keybindings.sh --prune
```

## Voltar aos mods antigos

```
claude plugin uninstall ec-studio@ec-studio
claude plugin marketplace remove ec-studio
claude plugin marketplace add eusener/ec-ide
claude plugin install ec-ide@ec-ide
claude plugin marketplace add eusener/ec-spec
claude plugin install ec-spec@ec-spec
```

Os atalhos antigos voltam da cópia que a migração guardou: copie o `keybindings.json.<data-hora>.bak` mais antigo dela por cima do `~/.claude/keybindings.json`.

## Atualizar

Em qualquer máquina com o ec-studio instalado:

```
scripts/update.sh
```

O script atualiza o marketplace e o plugin. Sem o ec-studio instalado, ele mostra os comandos para instalar.

## Publicar

Na máquina onde o mod é editado:

1. Edite o mod. Para ver ao vivo enquanto edita, abra uma sessão com `claude --plugin-dir mods/ec-studio`.
2. Publique:

   ```
   scripts/release.sh
   scripts/release.sh minor -m "feat(ec-studio): nova aba"
   ```

Regras do `scripts/release.sh [patch|minor|major] [-m "mensagem"]`:

- **Etapas.** O script roda as conferências do `scripts/check.sh`, as mesmas do [CI](#ci): valida o plugin, roda os testes do mod, confere a documentação e testa os scripts. Depois sobe a versão em `plugin.json`, commita, cria a tag `ec-studio-v<versão>`, faz o push e atualiza a cópia instalada nesta máquina.
- **Página de release.** Por último, `scripts/forge-release.sh` cria a página da release no provedor do `origin`, pelo `gh` (GitHub), `glab` (GitLab) ou `tea` (Gitea e Forgejo), com os assuntos dos commits do mod desde a tag anterior como notas. O provedor sai do host: `github.com` e `gitlab.com` pelo nome; outro host pela variável `EC_FORGE` (`gitlab` ou `gitea`), ou pelo login que só um dos CLIs tem nele. Se não der (CLI ausente, host desconhecido, release já existente, erro do CLI), o script avisa, mostra o comando para criá-la à mão e sai com 0: a tag já está no remoto. Para criar só a página de uma tag já publicada: `scripts/forge-release.sh <tag> [<tag-anterior>]`.
- **Falha.** Se a validação, um teste ou a documentação falhar, o script para antes de mexer na versão.
- **Branch e o que entra.** Só roda no branch `main`. Publica quando há mudança não commitada em `mods/ec-studio/`, e o commit leva só essa pasta. Também publica quando o mod mudou desde a última tag.
- **Mensagem.** Sem `-m`, o commit sai como `chore(ec-studio): versão X.Y.Z`.
- **Fora do mod.** Mudanças fora de `mods/` (este README, os scripts, `openspec/`) não passam pelo release: são commit e push comuns.

Os scripts têm um teste próprio, num `HOME` temporário com um `claude` falso:

```
scripts/test-scripts.sh
```

## CI

O GitHub Actions roda o `scripts/check.sh` no Linux e no macOS em cada push no `main`, em cada pull request e à mão (`.github/workflows/ci.yml`). Ele não usa segredos nem o login do Claude, e não publica nada.

Para rodar as mesmas conferências na sua máquina, com `claude`, `node` 24, `jq`, `git` e `python3`:

```
scripts/check.sh
```

- **Versão do Claude Code.** O CI instala a que está em `.github/claude-code-version`, e não a mais recente. Para mudar, troque o número, rode `scripts/check.sh` com essa versão instalada e faça o commit.
- **Num fork.** O Actions vem desligado: o dono o liga na aba **Actions** do fork. Depois disso, dá para disparar à mão com `gh workflow run ci.yml`.
