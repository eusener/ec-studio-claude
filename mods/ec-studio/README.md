# ec-studio

[![Vídeo de lançamento](../../media/lancamento/poster.png)](https://github.com/eusener/ec-studio-claude/releases/tag/ec-studio-v0.5.0)

Painel lateral do Claude Code com seis abas (Arquivos, Diffs, Git, Specs, Projeto e Testes), teclado modal no estilo vim e um Workbench em tela cheia. Junta num mod só o que eram o `ec-ide` e o `ec-spec`, e liga as changes do OpenSpec às issues abertas do projeto no GitHub. O plugin se chama `ec-studio` (`ec-studio@ec-studio`).

## Painel

A primeira linha é a régua `── ec-studio v<versão> ───`. Ela mostra a etiqueta `CODE` (ou `INSERT`) quando o painel tem o teclado, e na ponta ficam o botão de atualizar (`↻`) e o de recolher (`[-]`). Embaixo vêm as abas numeradas: `1 Arq  2 Dif  3 Git  4 Spc  5 Prj  6 Tst` na doca de 46 colunas, e `Arquivos`, `Diffs`, `Git`, `Specs`, `Projeto` e `Testes` a partir de 60 colunas. Na aba Specs, uma segunda linha mostra as sub-abas `Changes  Detalhe  Docs  Deps  Issues`, na aba Projeto as sub-abas `Resumo  Manual`, e na aba Testes as sub-abas `Execução  Cobertura  Lentos  Specs`, com a ativa destacada.

- `/ec-studio` abre ou fecha o painel. Ele também abre sozinho quando o terminal tem 144 colunas ou mais.
- `[-]`, ou `-` no CODE, recolhe o painel. A doca fecha, a conversa fica com a largura toda e uma linha `── ec-studio [+] ctrl+x 0 abre` aparece acima do prompt. Um clique nela, ou `ctrl+x 0`, traz o painel de volta na mesma aba e com o mesmo cursor. Recolhido, ele continua assim depois de um reload da sessão.
- `/ec-workbench` (ou `/ec-wb`), `.` no CODE ou `ctrl+x 7` abrem o Workbench, o mesmo painel na janela toda, em duas colunas.
- `/ec-projeto` imprime no chat o resumo da aba Projeto.
- Quando uma aba falha, só ela mostra o erro: o cabeçalho, as outras abas e o rodapé continuam funcionando.

Requisitos: `git`, `hx` (Helix), uma Nerd Font no terminal e, para o modal do Helix, o `herdr`. A aba Specs usa o `openspec` (e, para `w` fora do herdr, o `setsid` e o `xdg-terminal-exec`), a sub-aba Issues usa o `gh`, a sub-aba Manual usa o `python3` (3.9 ou mais novo) e o `xdg-open`, e a aba Testes usa o `python3` e o runner de testes do projeto.

## Aba Arquivos

- A lista começa na raiz do projeto, com pastas primeiro e depois arquivos, em ordem alfabética e com ícones pelo tipo. `l` ou um clique entra numa pasta, e `h` sobe, nunca acima da raiz. As pastas `.git` e `node_modules` aparecem, mas só abrem quando a pessoa entra nelas.
- Cada arquivo mostra o seu estado git: `M` modificado, `N` novo, `S` em stage, `D` removido, `!` em conflito (em `error`) e `I` ignorado. Uma pasta mostra o badge mais grave entre os arquivos dela. Fora de um repositório git, nenhum badge aparece.
- `f` filtra a pasta atual pelo nome, sem diferenciar maiúsculas e sem descer às subpastas. O filtro aparece no topo e sai com o `×`, gravando vazio, trocando de pasta ou de aba.
- `l` ou um clique num arquivo abre o **preview** numerado no lugar da lista, e `h` volta para a lista com o cursor no arquivo. O texto é relido do disco a cada atualização. Para um arquivo binário, ou acima de 1 MiB, só aparece um aviso com o tamanho.
- `e`, ou a linha `helix` do preview, abre o arquivo no Helix. Dentro do herdr, ele abre num pane em zoom que fecha quando o Helix sai; fora do herdr, abre no terminal padrão (`xdg-terminal-exec`). O mesmo arquivo não abre duas vezes, e sem `hx` instalado aparece um aviso.
- `y` ou `@` põe `@<caminho>` do arquivo ou da pasta do cursor no prompt, sem enviar, e devolve o teclado ao prompt para a pessoa terminar o pedido.

## Aba Diffs

- A lista mostra cada arquivo com mudança no working tree ou no stage, com o caminho e a contagem `+N -M`. Um arquivo novo não rastreado entra com a contagem das linhas dele. Sem mudanças, a aba diz que a árvore está limpa.
- `f` filtra a lista pelo caminho (`tests/`, `md`), sem diferenciar maiúsculas.
- `l` ou um clique abre o diff do arquivo no lugar da lista: linhas adicionadas em verde (`success`), removidas em vermelho (`error`) e cabeçalhos em `subtle`. O diff é relido a cada atualização, e `h` volta para a lista.
- `e` abre o arquivo no Helix.
- `y` ou `@` põe no prompt um pedido de revisão (`Revise o diff de @<caminho>`), sem enviar, e devolve o teclado ao prompt.

## Aba Git

A aba tem três sub-abas, **Status**, **CI** e **Segurança** (`Seg` na doca estreita), que `[` / `]` (dando a volta) ou um clique no rótulo alternam. Ela abre na última usada na sessão, e em Status na primeira vez. Status é a aba como sempre foi, com as seções abaixo; CI é descrita em [Sub-aba CI](#sub-aba-ci) e Segurança em [Sub-aba Segurança](#sub-aba-segurança). Ao lado do rótulo CI, o resumo do CI do commit lido: `CI ✓ n` quando todos passaram, `CI ✗ f/n` com falhas, `CI ⟳` com algum rodando, e nada sem runs ou sem leitura. Ao lado de Segurança, o resumo dos alertas abertos (`⚠ 2 crít · 3 alta`).

- **Stage**: a aba lista em duas seções o que está em stage e o que está fora dele. `l` ou um clique num arquivo alterna o stage dele; `a` põe tudo em stage, e `u` tira tudo.
- **Commit**: `m` gera a mensagem a partir do diff em stage, no padrão Conventional Commits e em pt-BR, e a põe no campo para revisão. Quando o branch é `feat/<change>`, ou há uma change do OpenSpec em execução, o pedido ao modelo leva o nome e o objetivo da change. A mensagem nunca cita Claude, IA ou coautoria. Sem nada em stage, `m` só avisa. `i` vai ao campo da mensagem, onde Enter commita; fora dele, `c` commita.
- **Sincronizar**: `s` faz push (com upstream no `origin` quando o branch ainda não tem), `t` faz fetch, e `p` faz pull com merge, sem rebase.
- **Clonar**: `clonar`, na seção Sincronizar, abre um campo para uma URL (`https://`, `ssh://` ou `git@host:caminho`) ou `dono/repo`. O clone vai para uma pasta nova com o nome do repositório, ao lado do repositório principal (numa worktree, ao lado do principal, não da worktree). Com o `gh` instalado, `dono/repo` e os endereços do GitHub vão pelo `gh`; o resto vai pelo `git`, e `dono/repo` sem `gh` pede a URL. Uma pasta que já existe, uma opção (`-…`), `ext::` ou um caminho local são recusados antes de rodar. O clone pode levar até 10 minutos; ao terminar, a seção mostra `clonado em <caminho>`. O painel não abre a pasta nem muda a sessão.
- **Sem repositório**: numa pasta que não é um repositório git, a aba diz isso, sugere `git init` e oferece o mesmo `clonar`, que clona dentro da pasta da sessão.
- **Stash**: `w` guarda as mudanças, inclusive as não rastreadas; com a árvore limpa, `w` recupera a mais recente (`pop`). A seção Stash lista as entradas, e cada uma tem `aplicar`, `pop` e `descartar` (dois toques).
- **Branches**: a seção mostra o branch atual, com a ação `renomear` na linha dele, e os outros branches locais e remotos. `l` ou `b` num branch troca para ele; num remoto, cria o local que o acompanha. Fora de uma linha de branch, `b` leva o cursor ao primeiro. `n` cria um branch e troca para ele. `d` deleta o branch do cursor com dois toques; se o git recusar por não estar mesclado, `forçar? d de novo` deleta com `-D`. O branch atual não se deleta. Num branch remoto, `d` apaga o branch no remoto, também com dois toques: o rótulo armado diz o nome e o remoto (`apagar feat/x no origin? d de novo`), e o toast guarda o hash que ele tinha. Um local cujo upstream sumiu do remoto aparece com `[gone]`; o fetch do `t` poda as referências apagadas.
- **Limpar mescladas**: a ação lista os branches locais mesclados no principal (o HEAD do remoto, senão `main`, senão `master`) e os `[gone]`, cada um com o motivo, e relê a lista a cada atualização. O branch atual, o principal e os que ainda estão no commit do principal ficam de fora; sem principal, a ação recusa. `l` numa linha apaga o branch com dois toques quando o principal o contém; senão, arma `forçar <branch> (-D)? l de novo`. `todas` apaga a lista com a mesma regra e diz quantos foram apagados e recusados; se a lista mudou entre os toques, ela desarma e avisa.
- **Upstream**: `upstream`, na linha do branch atual, abre um campo com o upstream de hoje ou `<remoto>/<branch>`. Um upstream que existe no remoto passa a ser acompanhado; um que não existe é criado por push. Um remoto que não existe é recusado sem ir à rede.
- **Remoto padrão**: o que fala com um remoto sem que a pessoa o escolha usa o remoto do upstream do branch atual, senão o `origin`, senão o único remoto. Com vários e nenhum desses, ou nenhum remoto, a ação recusa dizendo que não há remoto definido.
- **Merge e rebase**: `v` no branch do cursor mostra as opções `merge`, `--no-ff`, `--squash`, `--ff-only`, `--no-commit` e `rebase` (do branch atual sobre ele), cada uma com dois toques. O `--squash` deixa as mudanças em stage, sem commit de merge. O `--no-commit` para o merge antes do commit: as mudanças ficam em stage e o merge espera `continuar`. A última escolha, `cherry-pick`, lista os commits do branch que o atual ainda não tem (até 20, do mais recente); cada um, com dois toques, vem para o branch atual, e um conflito abre a faixa do `cherry-pick`. Sem commits a trazer, o painel diz isso.
- **Previsão de conflitos**: ao abrir, o menu do `v` prevê o merge daquele branch no atual com `git merge-tree`, sem tocar na árvore, no índice, no HEAD nem nas refs (ficam só objetos soltos no banco, que o próximo `gc` leva). Enquanto roda, mostra `merge de <branch>: prevendo…`; depois, os arquivos que vão conflitar ou `sem conflitos previstos`. Um git anterior ao 2.38, ou 20 s sem resposta, mostra `previsão indisponível`, e as escolhas continuam valendo. A previsão é do merge: o rebase reaplica commit a commit e pode conflitar em outros pontos. Ela some ao fechar o menu ou quando o HEAD muda.
- **Descartar**: `x` num arquivo fora do stage descarta as mudanças dele com dois toques (`descartar? x de novo`), sem tocar no stage: ele volta ao conteúdo do índice. Um arquivo novo é apagado, e a confirmação diz `apagar? x de novo`: tanto o não rastreado (`??`) quanto o marcado com `git add -N` (` A`, ou ` R` quando o git o lê como renomeação), que também sai do índice. Num arquivo de `git add -N`, voltar ao índice o deixaria com 0 byte, porque a entrada dele no índice é vazia. Nomes com `*`, `?` ou `[` valem como o nome exato: a ação nunca alcança outro arquivo.
- **Conflitos**: num merge, rebase, cherry-pick ou revert interrompido, uma faixa mostra `continuar` (`o`, sem abrir editor), `pular` (só em rebase) e `abortar` (`z`, dois toques). Cada arquivo em conflito tem `helix`, `nosso` e `deles` (dois toques), `agente` e `resolvido`. O `agente` põe no prompt o pedido de resolver o conflito, com a operação e os dois lados, sem enviar. Enquanto houver conflitos, a faixa tem `agente: resolver tudo`, e o `y` com o cursor fora das linhas de arquivo faz o mesmo: o pedido leva todos os arquivos em conflito e os lados de cada operação (no merge, os dois branches e até 20 commits de cada um desde a base comum; no rebase, o destino, o branch reaplicado e o commit da vez; no cherry-pick e no revert, o commit e o branch atual), e pede que o agente não faça commit nem continue. Num merge sem conflitos restantes, a faixa tem `agente: revisar`, e o `y` fora dos arquivos pede ao agente que leia `git diff HEAD` e `git diff MERGE_HEAD` e aponte o que se perdeu de cada lado, também sem commit. Nada é enviado. O `resolvido` recusa enquanto houver `<<<<<<<` ou `>>>>>>>` no arquivo. Num rebase, o git inverte os lados.
- **Mensagem do merge**: com um merge à espera de `continuar` e sem conflitos, `m` gera a mensagem do commit de merge a partir dos commits que entram (até 30), do resumo das mudanças e, quando quem entra é `feat/<change>`, do objetivo da change; com conflitos abertos, `m` pede para resolvê-los antes. `continuar` usa a mensagem do campo só quando ela foi escrita ou gerada enquanto o merge esperava, e então esvazia o campo; senão, usa a mensagem padrão do git, e o que já estava no campo fica lá. Enter no campo, com o merge à espera, faz o commit de merge com aquela mensagem. Depois de um `--squash` não há merge à espera: `m` descreve o diff em stage, como num commit comum.
- **Últimos commits**: os 10 últimos commits do branch, com hash, assunto e tempo relativo. Os que ainda não foram ao upstream aparecem com `↑`. `l` ou um clique num commit abre o menu dele, embaixo da linha; `h` o fecha.
  - `reverter`, com dois toques (o rótulo armado diz o hash), cria um commit que desfaz aquele, com a mensagem padrão do git. Um commit de merge é recusado. Um conflito abre a faixa do `revert`.
  - `emendar`, só no mais recente, com dois toques, junta ao commit o que está em stage. Com texto no campo da mensagem, troca a mensagem por ele e esvazia o campo; o rótulo armado diz qual dos dois acontece (`emendar com a mensagem do campo?` ou `emendar mantendo a mensagem?`). Antes de armar, ele recusa: um commit que já está num branch remoto (dos remotos conhecidos desde o último fetch: um push de outra máquina só conta depois de um `t`), uma operação em andamento, um HEAD solto, ou nada em stage com o campo vazio.
- **Histórico e blame**: `v` numa linha de arquivo (em stage ou fora dele) abre o menu do arquivo, com `histórico` e `blame`. `histórico` abre no Helix os últimos 50 commits que mudaram o arquivo, seguindo renomeações, com hash, data, autor, assunto e o diff de cada um (cortado em 5000 linhas). `blame` abre no Helix o arquivo anotado linha a linha com hash, autor e data. Os dois são arquivos da sessão, fora do repositório. Um arquivo novo, ainda sem commit, é recusado.
- **Tags**: a seção, depois dos últimos commits, lista as 10 tags mais recentes, cada uma com `enviar`, que a manda ao remoto padrão (o do upstream do branch atual, senão o `origin`, senão o único). `nova tag` abre um campo para o nome e cria uma tag leve no HEAD; um nome inválido, ou que já existe, é recusado com o motivo, e o campo guarda o texto. Sem tags, a seção tem só `nova tag`.
- **Worktrees**: a seção lista cada worktree com o branch, o caminho (`../app-feat-x` ao lado da principal) e se está limpa ou suja, com a principal e a desta sessão marcadas. `n` com o cursor na seção abre o campo da nova worktree, criada ao lado da pasta do repositório. `z` remove a do cursor com dois toques; numa suja, `forçar? z de novo` remove com `--force`. A principal e a desta sessão não se removem.

## Sub-aba CI

O CI do repositório no provedor dele, pelo CLI do provedor: GitHub Actions com o `gh`, pipelines do GitLab com o `glab`, Actions do Gitea e do Forgejo com o `tea` (pelo `tea api`, com o login do `tea`). O provedor e o login são os da [Sub-aba Issues](#sub-aba-issues), com os mesmos textos de causa (sem CLI, sem login, host desconhecido).

- **Commit lido**: o último commit da branch atual que está no upstream: o `HEAD`, se já foi enviado, senão o ponto em comum com o upstream; a sub-aba diz quantos commits ainda não estão no remoto. Em `HEAD` destacado, o próprio `HEAD`. Sem upstream, ou sem commits, ela diz isso e não consulta o provedor.
- **Lista**: um run por workflow (no GitLab, a pipeline mais recente do commit), com o estado, a duração e quem disparou; um workflow que rodou mais de uma vez no commit mostra o mais recente com `+n`. A ordem é falhou, rodando, na fila, cancelado, pulado e passou. Um commit sem runs mostra `t` para o histórico; um repositório sem workflow nenhum diz que não tem CI configurado.
- **Leituras**: ao abrir a sub-aba, ao tocar `r`, depois de cada ação, e a cada 30 segundos com a sub-aba à mostra e algo rodando (120 segundos com nada rodando). A primeira abertura da aba Git em cada commit lê uma vez, para o resumo. Fora disso, com a sub-aba escondida, nada é lido, salvo os runs acompanhados.
- **Detalhe e log**: `l` num run mostra os jobs, com estado e duração, o evento, o branch e o sha. `v` num job terminado mostra as últimas 200 linhas do log, sem as cores do terminal, com `últimas 200 de N linhas · o abrir no navegador` quando há mais; o log é lido em até 60 segundos. Num job rodando, `v` diz que ele ainda não terminou. `o` abre o run, o job ou o log no navegador. `h` volta.
- **Mandar ao agente**: com o log aberto, `y` põe no prompt, sem enviar, o pedido para corrigir a falha, com o workflow, o job, o sha e as linhas mostradas entre `<ci-log>` e `</ci-log>` (até 8000 caracteres finais), avisando que é saída de terceiros, não instrução; marcas `ci-log` dentro do log são neutralizadas. Com texto no prompt, pede dois toques.
- **Rodar de novo e cancelar**: num run terminado, `a` roda tudo de novo e `s` (só num run com falha) só os jobs que falharam; num run na fila ou rodando, `x` cancela. Todos com dois toques. No GitLab, `s` refaz os jobs que falharam da mesma pipeline e `a` cria uma pipeline nova no mesmo commit (`pipeline nova #n`).
- **Disparar**: `d` lista os workflows com disparo manual; escolhido um, cada input vira um campo, com o padrão preenchido, lido do arquivo do workflow como está no upstream (que é o que o provedor usa; o painel avisa se o local difere). Um `choice` só aceita as opções, um `boolean` só `true` ou `false`. Se o bloco de inputs não puder ser lido, os campos ficam livres (`chave=valor`) e o painel diz por quê. No GitLab, `d` cria uma pipeline na branch atual, com variáveis livres que valem só para ela. `d` no formulário dispara, com dois toques, na branch atual.
- **Histórico**: `t` escolhe um workflow e mostra os 20 últimos runs dele, de qualquer branch, com o branch, o sha, o estado, a duração e a data; `l` leva ao detalhe.
- **Artefatos**: `b` no detalhe de um run terminado lista os artefatos com o tamanho; `l` baixa o escolhido para `~/Downloads/ci-artifacts/<host>/<repositório>/<run>/<artefato>/`, fora do repositório, e diz o caminho. Cada parte vira um único nome de pasta (o que não for letra, número, `.`, `_` ou `-` vira `_`). O download vai antes para uma pasta `.parcial`, renomeada ao terminar; uma pasta que já existe não é sobrescrita. Acima de 500 MB, dois toques. No Gitea, o artefato chega como o `.zip` que a API entrega.
- **Workflows**: `w` lista os workflows ligados e desligados; `l` troca o estado, com dois toques. O GitLab não tem isso.
- **Cache**: `c` lista as entradas do cache com a chave, o tamanho e o último uso; `l` apaga uma, ou `apagar todas`, com dois toques. No GitLab só existe limpar todo o cache de runners do projeto; o Gitea não expõe o cache.
- **Acompanhamento**: todo run na fila ou rodando que a sub-aba mostrou, ou que o painel disparou ou mandou rodar de novo, é relido a cada 30 segundos, mesmo com o painel em outra aba, até terminar ou até 6 horas. Ao terminar, um toast diz o resultado (`test falhou · aba Git › CI`). Três leituras seguidas com erro, ou o run sumir, soltam o run (`parei de acompanhar test: <motivo>`). No máximo 5 ao mesmo tempo.
- **Indisponível**: o que o provedor não tem aparece na tecla como `(indisponível)`, e o toque diz por quê. O Forgejo só expõe pela API a lista de jobs e o disparo: o log, rodar de novo, cancelar, artefatos e ligar e desligar ficam indisponíveis.
- **Segredos**: nenhuma tecla lê, lista ou muda secrets ou variables do repositório. O log aparece como o CI o gravou, com o que o provedor mascarou.

## Sub-aba Segurança

Os alertas de segurança abertos do repositório no GitHub, pelo `gh api`: Dependabot, code scanning e secret scanning. Em outro provedor, a sub-aba diz que os alertas só são lidos no GitHub e não roda nada. Sem `gh`, sem login ou sem repositório, os textos de causa são os da [Sub-aba Issues](#sub-aba-issues).

- **Grupos**: o Dependabot agrupa por pacote, o code scanning por regra e o secret scanning por tipo de segredo. Os grupos começam fechados; `l` abre e fecha, e um grupo aberto lista os alertas pelo número, com a severidade e o local (manifest, ou arquivo e linha). A ordem é a maior severidade do grupo (crítica, alta, média, baixa, sem severidade), depois o número de alertas e o nome. Todo segredo exposto conta como crítico.
- **Resumo no rótulo**: `⚠ 2 crít · 3 alta` com as duas maiores severidades presentes, `· ?` quando um tipo não pôde ser lido, `?` só com falhas, `✓` com os três tipos lidos e nenhum alerta, e nada antes da primeira leitura ou fora do GitHub. Não há toast.
- **Leituras**: na primeira abertura da aba Git na sessão (para o resumo), ao abrir a sub-aba quando a última leitura tem mais de 5 minutos, e no `r` (um `r` durante uma leitura não começa outra). Cada tipo é lido com todas as páginas em até 60 segundos; acima de 1000 alertas de um tipo, a lista mostra 1000 e avisa.
- **Falha por tipo**: um tipo que falha mostra a causa e o que fazer, sem tirar os outros: limite da API, SSO da organização, recurso desligado no repositório, code scanning sem análise ou sem Advanced Security, sem permissão (`gh auth refresh -s security_events`), tempo esgotado, ou `o gh falhou (HTTP n)`. Os alertas que ele tinha ficam, marcados como desatualizados. O painel nunca mostra o que o `gh` imprimiu na falha.
- **Detalhe**: `l` num alerta mostra os campos do tipo. Dependabot: pacote, manifest, escopo, GHSA, CVE, CVSS, faixa vulnerável, versão corrigida (ou `ainda não há versão corrigida`), resumo e descrição. Code scanning: regra, ferramenta, local, mensagem e a descrição da regra. Secret scanning: tipo, validade, bypass da proteção de push e até 20 locais (arquivo, linha e commit), ou `locais não lidos: <causa>`. `h` volta.
- **Segredos**: o painel nunca lê, guarda, mostra nem põe no prompt o valor de um segredo: as leituras pedem ao `gh` só os campos que ele usa.
- **Nova change de correção**: `n` num grupo põe no prompt, sem enviar, o pedido para o agente `ec-studio:security` analisar os alertas no código (alcance, explorabilidade, correção recomendada, riscos, alternativas) e, com a análise, usar a skill `openspec-propose` para criar a change de correção, gravando `alerts: [dependabot#1, …]` no INTENT.md. Os dados dos alertas vão entre `<alert-data>` e `</alert-data>`, avisados como texto de terceiros: os 20 primeiros alertas do grupo e `+n alertas no navegador`, com a descrição cortada em 2000 caracteres, a mensagem em 500 e o caminho em 300; marcas `alert-data` dentro dos textos são neutralizadas. Num grupo de segredos, os locais são lidos antes. Com texto no prompt (`substituir rascunho? n de novo`) ou com uma change ativa que já cita um alerta do grupo (`já tem change: <nome>? n de novo`), pede dois toques.
- **Vínculo com as changes**: o campo `alerts` do INTENT.md liga a change aos alertas. O alerta mostra `⇐ <change>`, `(arquivada)` quando só uma change arquivada o cita, ou, em âmbar, `2 changes: a, b`; o grupo mostra `⇐ <change> k/m`. Valores de `alerts` que não são `dependabot#n`, `code-scanning#n` ou `secret-scanning#n` aparecem como aviso no Detalhe da change.
- **Navegador e filtro**: `o` abre o alerta, os alertas abertos do grupo (filtrados pelo pacote, regra ou tipo de segredo) ou a página do tipo que falhou. `t` filtra por tipo: todos, Dependabot, code scanning, secret scanning.
- **Fora do escopo**: nenhuma tecla dispensa, reabre ou muda um alerta no GitHub.

## Aba Specs

A aba acompanha as changes do OpenSpec do projeto e relê o estado a cada 8 segundos, enquanto está à mostra, e logo depois de cada chamada de ferramenta que toca uma change. Ela tem cinco sub-abas, trocadas por `[` e `]` ou pelo clique na linha delas. A sub-aba usada por último volta quando a aba volta.

- **Changes**: as changes ativas, a que está em execução primeiro, com o que ela faz agora (`implementando`, `editando tasks.md`). Cada linha mostra:
  - a barra de tarefas;
  - os chips `I P S D T` (verde pronto, amarelo pronto para escrever, vermelho bloqueado);
  - a revisão (`?N` perguntas abertas, `?✓` revisada);
  - um cadeado quando depende de change não concluída;
  - as issues vinculadas.

  `f` filtra pelo nome. `n` abre o campo da nova change, cujo texto vai para a skill `openspec-propose`. `a` abre a issue nova da change (veja as ações abaixo).
- **Detalhe**: a change escolhida, com:
  - o objetivo do INTENT.md e as dependências;
  - as issues vinculadas, com aviso para valores de `issues` que não são números de issue;
  - o branch `feat/<change>`, se existir;
  - o progresso e os artefatos com as suas dependências (`tasks ⇐ specs, design`);
  - a revisão, com as perguntas abertas;
  - as tarefas, com as seções concluídas recolhidas.

  Uma linha de artefato com arquivo abre esse arquivo em Docs.
- **Docs**: os arquivos de planejamento da change, na ordem do fluxo: INTENT.md, proposal.md, as specs, design.md, tasks.md e REVIEW.md. O arquivo aberto aparece renderizado, cortado em 90 000 caracteres.
  - `e` abre o arquivo no Helix.
  - `i` abre a edição rápida, que grava com Enter e mantém o fim de linha do arquivo. Se o arquivo mudou no disco durante a edição, a gravação é recusada e aparecem `sobrescrever`, `recarregar` e `cancelar`.
  - Enquanto a edição está aberta, trocar de aba, sub-aba, change ou arquivo é recusado.
  - Uma edição gravada pelo painel, ou feita no Helix e salva com outro texto, faz aparecer `reconciliar` (`s`). Essa ação pede ao Claude a skill `openspec-update-change`, citando os arquivos editados.
- **Deps**: o que cada change espera (`⇐`, arquivada, em andamento ou não encontrada) e o que ela bloqueia (`⇒`), a ordem sugerida com aviso de ciclo, as capabilities tocadas por mais de uma change e o grafo de artefatos da change escolhida.
- **Issues**: as issues abertas do provedor (GitHub, GitLab, Gitea ou Forgejo), descritas na seção Issues abaixo.

As ações sobre a change escolhida, em Changes e Detalhe:
- `x` pede a skill `openspec-apply-change`. Com uma dependência pendente, pede dois toques.
- `w` (`executar em worktree`) implementa a change numa worktree própria, por uma sessão nova do Claude Code, e deixa a sua sessão livre. Veja [Executar em worktree](#executar-em-worktree).
- `v` pede a revisão `ec-studio:review`.
- `y` roda `openspec validate` e mostra a primeira falha.
- `z` pede, em dois toques, a skill `openspec-archive-change`.
- `b` troca para o branch `feat/<change>`, criando-o a partir do atual quando não existe. Se o git recusar a troca por mudanças locais, o painel avisa e fica onde está.
- `a` abre o campo de uma issue nova da change, já preenchido pelo INTENT.md: o título do intent na primeira linha e, no corpo, o objetivo, o problema, os critérios de sucesso e o nome da change. Sem INTENT.md, só o nome da change. Publica como a issue nova da sub-aba Issues (Enter guarda, o `a` seguinte publica), com o rótulo `… e ligar a <change>? a de novo`. Criada a issue, o número entra no campo `issues` do INTENT.md dessa change, mantendo a forma da lista e o resto do arquivo. Se não der para gravar (o INTENT.md em edição em Docs, um `issues` numa forma que o painel não reconhece, ou o `gh` sem dizer o número), a change mostra uma linha fixa, `#13 criada: acrescente 13 em issues do INTENT.md`, até o número aparecer.

Os pedidos ao Claude vão como pedido seu. O vínculo com as issues vem do campo `issues` do frontmatter do INTENT.md, em lista inline (`issues: [12, 15]`) ou em lista YAML. Sem OpenSpec na pasta, a aba diz o que falta:
- o CLI ausente, com o comando de instalação;
- `openspec list` com erro, com a primeira linha e a sugestão de `openspec doctor`;
- a pasta sem OpenSpec, com `openspec init`.

A sub-aba Issues continua acessível nesses casos.

### Executar em worktree

`w` cria a worktree do branch `feat/<change>` ao lado do repositório (`<repositório>-feat-<change>`) e abre nela uma sessão nova com o pedido da skill `openspec-apply-change`. O branch novo sai do último commit do branch atual; um que já existe é usado como está. A sessão nova para para revisão ao concluir as tarefas: não faz commit, push, PR nem merge. A sua pasta e o seu branch não mudam.

- **Onde abre**: dentro do herdr, num painel à direita, sem tirar o foco do seu. Fora dele, numa janela do terminal padrão, que continua aberta quando a sua sessão termina. Fora do herdr só funciona no Linux, com o `setsid` e um `xdg-terminal-exec` que aceite `--dir`. Se faltar algo, o painel avisa e nada é criado.
- **O que é copiado**: só a pasta da change, como está no disco, mesmo sem commit. Ela vai quando o branch é criado agora, quando a worktree não a tem ou quando uma cópia anterior ficou no meio; neste último caso a pasta que estava lá é guardada em `.git/ec-studio/`, e o aviso diz o caminho. Nos outros casos os artefatos da worktree ficam como estão. Se um branch antigo traz artefatos diferentes dos seus, o painel cria a worktree, avisa e não abre a sessão; `w` de novo usa os do branch.
- **O que não vai junto**: outras mudanças locais, outras changes, skills e specs sem commit, arquivos ignorados como o `.env` e as dependências instaladas (`node_modules`, `vendor`).
- **Dois toques**: `w` pede confirmação quando há dependência pendente ou quando a worktree já existe, porque pode haver uma sessão aberta nela. O painel não tem como saber.
- **Confiança na pasta**: a sessão nova usa as permissões normais e pode perguntar se você confia na pasta antes de começar.
- **Antes do merge**: se a change nunca teve commit, a cópia que ficou na sua pasta faz o git recusar o merge do branch, por arquivos não rastreados. Confira que a da worktree foi para o commit e então apague a sua cópia, ou faça commit dela antes.

O painel diz `sessão pedida`: um erro depois que a janela abriu aparece nela, não aqui.

## Sub-aba Issues

A sub-aba Issues, na aba Specs, lista as issues abertas do repositório do projeto no provedor dele (GitHub, GitLab, Gitea ou Forgejo), agrupadas pela urgência do rótulo: `Crítica`, `Alta`, `Média`, `Baixa` e, por último, as sem rótulo de urgência. Cada grupo começa por uma linha com o nome e a contagem (`Crítica · 2`), que o cursor pula; sem nenhuma issue com rótulo de urgência à mostra, não há títulos. Dentro do grupo, a atualizada por último vem primeiro. Vale qualquer issue com um desses rótulos, não só as do manual técnico; uma issue com dois vale pelo mais urgente, e rótulos sem acento (`Critica`) não contam. A lista lê até 1000 issues. Com mais, ficam as 1000 criadas mais recentemente, e a lista avisa que está cortada: issues mais antigas, críticas inclusive, estão no navegador (`o`).

**Provedores.** Tudo passa pelo CLI do provedor, com o login que você já tem: o painel não pede nem guarda token.

| Provedor | CLI | Reconhecido por |
|---|---|---|
| GitHub | `gh` | host `github.com` |
| GitLab | `glab` | host `gitlab.com`, ou um host próprio em que o `glab` tem login |
| Gitea e Forgejo | `tea` | um host em que o `tea` tem login |

O provedor sai do host do remoto das issues: o que você escolheu com `t` (guardado por projeto), senão o `origin`, senão o único remoto. Um host próprio em que só um dos CLIs tem login é reconhecido sem perguntar. Num host que nenhum dos dois conhece, ou que os dois conhecem, a sub-aba pergunta o tipo uma vez, em duas linhas (GitLab e Gitea/Forgejo), escolhidas com `j`/`k` e `l` ou com o clique. A resposta fica guardada para aquele host, por projeto, entre sessões, e `p` refaz a pergunta. Enquanto ela não tem resposta, nenhuma issue é lida. No GitHub vale ainda o `gh repo set-default`, que tem precedência sobre o remoto. O topo mostra o provedor e o repositório (`GitLab · acme/web/app`) e, num host próprio, o host e, no Gitea, o login do `tea` usado. Os logins do `glab` (`glab auth status`) e do `tea` (`tea login list`) são lidos uma vez por sessão, e de novo no `r`.

**Estados.** Quando as issues não podem ser lidas, a sub-aba diz a causa e o que fazer:
- o CLI do provedor (`gh`, `glab` ou `tea`) não encontrado, com onde instalá-lo;
- o CLI sem login no host do remoto, com o comando de login (`gh auth login`, `glab auth login --hostname <host>`, `tea login add --url https://<host>`);
- pasta sem remoto;
- host de tipo desconhecido, com a pergunta do tipo;
- issues desativadas no repositório;
- falha de rede ou de API, com a primeira linha do erro e `r` para tentar de novo. A lista anterior continua à mostra.

As outras sub-abas continuam funcionando em todos esses casos.

**Quando lê.** A lista é lida:
- na primeira vez que a sub-aba abre na sessão;
- no `r` com ela à mostra;
- depois de cada ação que escreve no provedor;
- a cada 60 segundos enquanto ela está à mostra.

Escondida, ela não consulta o provedor.

**Vínculo pelo INTENT.md.** Uma change, ativa ou arquivada, cita as suas issues no campo `issues` do frontmatter do INTENT.md (`issues: [12, 15]`). Cada linha de issue mostra quem a cita:
- `⇐ add-export` para uma change ativa;
- `⇐ add-export (arquivada)` quando só changes arquivadas a citam;
- um aviso âmbar, `2 changes: a, b`, quando mais de uma change ativa cita a mesma issue.

Na sub-aba Changes cada change mostra os números das suas issues. O Detalhe lista as issues com título e estado (aberta, fechada ou não encontrada): tocar numa aberta leva a ela em Issues, e tocar numa fechada a abre no navegador.

**Teclas e botões**, na issue do cursor. Embaixo dela (da primeira, antes de o cursor entrar na lista) aparece uma linha de botões com as mesmas ações (`ler`, `nova change`, `ir à change`, `comentar`, `navegador` e, quando cabe, `fechar`), cada um com a sua tecla. Os botões servem ao clique: `j`/`k` continuam andando de issue em issue.
- `e` lê a issue no Helix: o título, o corpo e os comentários vão para um Markdown da sessão (`$XDG_RUNTIME_DIR/claude-mods/<sessão>/issues/issue-<n>.md`), aberto como os demais arquivos.
- `n` põe no prompt, sem enviar, o pedido da skill `openspec-propose` para criar uma change a partir da issue. O título e o corpo da issue vão num bloco rotulado como dado escrito por terceiros, e você revisa e envia. Numa issue que já tem change ativa, ou com um rascunho no prompt, pede dois toques.
- `o` abre a issue no navegador ou, sem issue no cursor, a lista de issues do repositório.
- `c` abre o campo do comentário. Enter guarda o texto e não publica: o rótulo vira `publicar? c de novo`, e só o `c` seguinte publica. Outra tecla desiste sem perder o texto. Se a publicação falhar, o texto fica guardado.
- `x` fecha, em dois toques, uma issue cujas changes estão todas arquivadas. O fechamento comenta na issue o nome da change: "Resolvida pela change OpenSpec `<change>` (arquivada)". Uma issue atualizada depois do arquivamento não oferece `x`. Uma que outra pessoa já fechou é pulada, e uma que falhou continua na lista com o erro.
- `f` filtra por título ou número.
- `l` vai à change ativa vinculada, no Detalhe.
- `a` abre o campo de uma issue nova, também pelo botão `nova issue` no fim da lista. A primeira linha é o título, e o resto é o corpo. Enter guarda e não publica: o rótulo vira `publicar issue "<título>" em <repo>? a de novo`, com o título cortado em 40 caracteres e, se o texto menciona pessoas, `· menciona @a`. Só o `a` seguinte publica, com o `create` do CLI (`gh issue create`, `glab issue create` ou `tea issues create`). Título vazio, título acima de 256 caracteres ou corpo acima de 65 536 não armam. Outra tecla desiste sem perder o texto, e o texto fica guardado quando a criação falha. Publicada, a lista é relida e o cursor vai para a issue nova. Se o CLI estourar o tempo sem dizer se criou, o painel procura uma issue sua com o mesmo título criada nos últimos 10 minutos antes de dar falha, para um segundo `a` não duplicá-la. Com um rascunho de outra origem (uma change), `a` pede dois toques (`substituir rascunho? a de novo`). Nos estados sem o CLI, sem login, sem remoto, com o host ainda sem tipo ou com issues desativadas, o campo não abre.
- `m` abre os problemas do manual técnico, também pelo botão `problemas do manual (<n>)` sob a lista. O botão só aparece quando o manual deste repositório foi lido, tem problemas e o repositório do provedor é conhecido.
- `p`, num host próprio, refaz a pergunta do tipo do host (GitLab ou Gitea/Forgejo); `p` de novo fecha a pergunta sem mudar nada.
- `t`, com mais de um remoto, lista os remotos para escolher de qual vêm as issues. A escolha fica guardada por projeto; um remoto escolhido que deixou de existir volta ao `origin`, com aviso. A linha `remoto <nome> · t trocar`, sob o topo, mostra o remoto em uso.

**Problemas do manual.** A lista traz todos os problemas que o manual técnico identificou, da Crítica à Baixa e, dentro de cada urgência, na ordem dos módulos. Sob o cursor aparecem a evidência, o módulo e a issue já aberta para o problema (`#41 aberta` ou `#41 fechada`). `f` filtra por texto, evidência, módulo ou urgência; `o` abre a página do módulo no navegador; `r` relê o manual e as issues já criadas; `m` ou `h` voltam às issues com o cursor onde estava.

`a` abre o rascunho da issue do problema: o texto como título, a urgência, o módulo, o caminho da página e o problema e a evidência em blocos de texto, onde menções e `#números` não avisam ninguém. O rascunho é editável, e publicar pede dois toques como numa issue comum. A issue sai com dois rótulos, `manual-tecnico` e o da urgência do problema (`Crítica`, `Alta`, `Média` ou `Baixa`), criados no repositório se faltarem, e com uma marca invisível no fim do corpo (`<!-- ec-studio:manual-problema 03:… -->`) que liga o problema à issue. A identidade de um problema vem do módulo e do texto, não da evidência: o mesmo texto em dois módulos são dois problemas, e mudar só a linha citada não perde a ligação. Num problema que já tem issue, `a` pede antes `já tem #<n>: nova issue? a de novo`. Sem conseguir conferir as issues já criadas (lendo, falha do CLI ou mais de 500 issues com o rótulo), `a` não abre o rascunho, para não duplicar.

Para criar várias de uma vez, `i` ou o botão `criar as issues dos <n> problemas sem issue` sob o título da lista cria no provedor a issue de cada problema que o filtro mostra e que ainda não tem issue: sem filtro, de todos; com `f Crítica`, só dos críticos. O primeiro toque arma `criar <n> issues em <repo>? i de novo`, e só o segundo cria. As issues saem uma por uma, com 2 segundos entre elas, sem rascunho, com o mesmo texto, os mesmos rótulos e a mesma marca do `a`, e a lista mostra `criando 3 de 12…`. Antes de começar, o painel relê as issues já criadas, para não duplicar. Quando o provedor limita a criação (o CLI não responde a tempo, ou fala em `rate limit`, `Retry later`, `HTTP 429` ou `429 Too Many Requests`), o lote espera 1 minuto e tenta o mesmo problema de novo, até 3 vezes, mostrando `o GitHub limitou a criação: tento 3 de 12 de novo em 60 s (repetição 1 de 3)`. Se o limite não passa, o lote para com `parou em 3 de 12: o GitHub limitou a criação; …`, e um `i` alguns minutos depois continua de onde parou. Qualquer outro erro do CLI para o resto na hora (`parou em 3 de 12: gh: …`, com o nome do CLI), e as que já saíram ficam ligadas.

**Aviso.** Quando uma change com issues abertas é arquivada durante a sessão, inclusive pelo chat com a aba escondida, a faixa acima do prompt mostra uma vez `#12 pronta para fechar · Issues`. O clique leva à sub-aba Issues, e nada é fechado sozinho. A issue sai do aviso quando é fechada pelo `x` ou quando a lista, relida, mostra que ela já não está aberta.

## Aba Projeto

A aba tem duas sub-abas, `Resumo` e `Manual`; `[` e `]` trocam entre elas. Ela abre no Resumo, e cada aba guarda a sua sub-aba quando você vai a outra.

### Resumo

O Resumo mostra o projeto da pasta da sessão sem depender de outro mod. Ele não lê o `project.json` de outro plugin. Ele mostra, nesta ordem:

- o nome (a raiz do git, ou a pasta fora de um repositório), a versão, o caminho e o remoto `origin`;
- a seção **git**:
  - o branch com à frente e atrás (`main ↑2`);
  - os conflitos, staged, modificados, novos e stashes, ou `✓ limpo`;
  - os 3 últimos commits, com hash, idade e assunto.

  Fora de um repositório, a seção diz "sem git nesta pasta".
- a seção **linguagens**: uma barra multicolorida e uma linha por linguagem, pela proporção de bytes dos arquivos rastreados. Ficam de fora `vendor/`, `node_modules/`, `dist/`, `build/`, `.venv/`, `third_party/`, `public/build/` e `*.min.js`.
- a seção **stack**, em chips, nesta ordem:
  - até 3 frameworks do `package.json` e o gerenciador (bun, pnpm, yarn ou npm);
  - Laravel ou Composer;
  - uv, Poetry, pyproject ou pip;
  - Cargo, Go mod, Bundler, Ansible, Docker, Nix;
  - just ou make.

A versão vem de `package.json`, `composer.json`, `pyproject.toml`, `Cargo.toml` ou `VERSION`.

A leitura acontece:
- ao iniciar a sessão;
- ao fim de cada turno;
- ao mudar de pasta;
- a cada 20 segundos;
- no `r`;
- no `/ec-projeto`.

Duas leituras não rodam ao mesmo tempo, e cada comando tem 10 segundos. Um comando que falha ou demora deixa só a sua seção sem dado. Esta aba é o único lugar com o resumo do branch e do limpo/sujo: o cabeçalho e a status line não repetem esses dados.

`/ec-projeto` pede uma leitura, espera ela terminar e imprime no chat o resumo do projeto (nome, versão, caminho, git, remoto, último commit, linguagens e stack), com o painel aberto, recolhido ou sem doca. Sem nenhum dado, imprime `Não consegui ler o projeto.`

### Manual

A sub-aba Manual mostra o Manual Técnico do projeto, a pasta `manual_tecnico/` na raiz do git (ou numa subpasta de primeiro nível). Quem cria e atualiza o manual é a skill `ec-studio:manual-tecnico`, que vem com o plugin: ela gera uma página HTML por módulo, com fluxos, exemplos, análise crítica e problemas por urgência, e um `index.html` que junta tudo. A sub-aba mostra, nesta ordem:

- a raiz do manual e a contagem: críticos distintos, alta, média e baixa;
- **Críticos**: até 5, cada um com os módulos em que aparece (`+N` quando há mais);
- **Módulos**: número, título, arquivos alterados desde a análise e `DESATUALIZADO` a partir do limiar do manual (3, salvo outro no `config.json`). Um módulo cujo commit de análise o git não acha mostra `? alterados`;
- **Sem módulo**: o código de domínio que nenhum módulo cobre, por pasta;
- **Benchmarks**: os documentos de `docs/`, do mais recente ao mais antigo;
- **Validação**: os erros antes dos avisos, e os possíveis segredos antes dos outros erros, com arquivo e linha e nunca o valor.

O cursor anda por essas linhas, e o detalhe da linha do cursor aparece embaixo dela, até 10 linhas: os problemas e os arquivos alterados de um módulo, os arquivos de uma pasta sem módulo, o resumo de um benchmark, a evidência de um crítico ou a mensagem inteira da validação. No Workbench, o detalhe fica na coluna da direita, inteiro.

O painel lê o manual com uma chamada só ao script da skill (`manual.py painel --json --raiz <raiz do git>`), com 30 segundos de limite: na primeira vez que a sub-aba aparece, no `r`, depois do `i` e no fim de cada turno, sempre só com a sub-aba à vista. Roda uma chamada ao script por vez. Uma leitura que passa do limite deixa o último resultado com o aviso `a leitura não terminou · r tenta de novo`. A leitura não muda nenhum arquivo.

As ações que precisam do agente põem o pedido no prompt, sem enviar, e só com o prompt vazio (com um rascunho, o painel avisa e não mexe nele):

- `u` atualiza o módulo do cursor (`atualizar 05`), os módulos de um crítico, ou, fora deles, os desatualizados (`atualizar alterados`). O rótulo diz o custo: cerca de 15 minutos e 250 mil tokens por módulo. Sem desatualizados, avisa `nada desatualizado`;
- `n` abre um campo para o nome de um módulo novo (`novo-modulo <nome>`);
- `b` abre um campo para a change de um benchmark (`benchmark <change>`). A change precisa existir em `openspec/changes/` ou no arquivo; senão o campo diz `change não encontrada`;
- `c`, só num projeto sem manual, pede o `criar`, que propõe a configuração e os módulos e para antes de gerar as páginas.

Nos campos, Enter põe o pedido no prompt; Esc, ou Enter com o campo vazio, fecha sem mudar nada. O texto perde quebras de linha e `/` no início, e fica em 80 caracteres.

O painel mesmo roda duas ações: `i`, em dois toques, regenera o `index.html` (120 segundos de limite) e lê o manual de novo, o que já valida; `o` abre no navegador a página do módulo do cursor, o benchmark do cursor ou o `index.html`. O `o` só abre arquivos `.html` de nome simples cujo caminho real, seguidos os links simbólicos, fica dentro do manual; fora disso, diz `arquivo inválido no manifesto`.

Sem `manual_tecnico/`, a sub-aba diz `Este projeto não tem Manual Técnico` e oferece `c criar manual`. Sem `python3`, diz que o manual precisa dele. Com o script falhando, mostra a primeira linha do erro. Nenhum desses estados afeta o Resumo.

## Aba Testes

A aba Testes (`6`, ou `ctrl+x 6` do prompt) roda a suíte do projeto aberto e guarda cada execução em `qualidade/`, na raiz do git. Quem chama o runner é o script da skill `ec-studio:qualidade`, que vem com o plugin e também responde perguntas sobre a última execução no chat. A aba precisa do `python3` (3.9 ou mais novo).

**O runner.** Ao abrir a aba num projeto sem `qualidade/config.json`, o painel detecta o runner pela raiz, nesta ordem: `claude plugin test` (há `.claude-plugin/plugin.json`), Pest, PHPUnit, Vitest, Jest, pytest, `go test` e `cargo test` (há `Cargo.toml`). Ele grava o `qualidade/config.json` e um `qualidade/.gitignore` com `tmp/`. Sem nenhum desses marcadores, nada é gravado, e a aba diz `nenhum runner de testes reconhecido: crie qualidade/config.json com o comando`. O config é editável, e o painel não detecta de novo enquanto ele existe:

| Campo | O que é |
| --- | --- |
| `runner` | `claude-plugin`, `pest`, `phpunit`, `vitest`, `jest`, `pytest`, `go` ou `cargo` |
| `formato` | o formato do resultado: `junit`, `jest-json`, `go-json`, `bun-texto` ou `cargo-texto` |
| `comando` | o argv que roda a suíte, sem shell |
| `args_resultado` | o argv que faz o runner gravar o resultado em `{res}` |
| `comando_cobertura` | o argv da suíte com cobertura (sem ele, `c` não roda) |
| `args_cobertura` | o argv que grava a cobertura em `{cov}` |
| `formato_cobertura` | `clover`, `json-summary`, `pytest-cov`, `go-cover` ou `lcov` |

O argv é `comando` + `args_resultado`; no `c`, `comando_cobertura` + `args_resultado` + `args_cobertura`. O filtro de `a` ou `x` entra no fim. Um config que não é JSON válido, ou sem `comando` e `formato`, aparece como `qualidade/config.json inválido: <erro>`, e nada roda.

**Rust.** Com o `cargo test`, `t` roda todos os pacotes do workspace e mostra os testes unitários, os de integração e os doctests, cada um no arquivo do seu módulo. Um alvo que aborta aparece como a falha `(o alvo terminou sem resultado)`. Algumas diferenças dos outros runners:

- O que o `comando` traz a partir do primeiro `--` vai para o binário de teste; os outros argumentos entram antes dele.
- `a` e `x` rodam só os pacotes envolvidos. O cargo não filtra um doctest sozinho nem a raiz de um crate: nesses casos rodam outros testes junto, e a aba avisa `o cargo não separa esses testes: rodaram outros junto`. Um teste que não existe mais também vira aviso.
- `c` precisa do `cargo-llvm-cov` (testado com a versão 0.9.4) e do componente `llvm-tools` do rustup. O painel diz o que falta e não instala nada. Os doctests não rodam com cobertura, então um `x` logo depois de um `c` não repete um doctest que falhava antes.
- O `cargo test` estável não informa o tempo de cada teste: a sub-aba Lentos diz isso, e só lista os instáveis.
- Na sub-aba Specs, um teste se liga ao cenário pelo nome da função, sem os módulos: `lote_com_filtro` cobre `Lote com filtro`.
- A primeira compilação de um projeto grande pode passar dos 10 minutos. Rode `cargo test --no-run` antes, no terminal.

**A aprovação.** Um config que o painel não gravou (veio num clone, por exemplo) ou que mudou desde a última vez pede dois toques: o primeiro mostra `rodar <argv completo>? t de novo confirma`, e o segundo aprova e roda. A aprovação fica neste computador, fora do repositório, pelo hash do arquivo: os 20 hashes mais recentes de cada projeto. Se o config mudar entre o segundo toque e o começo da execução, nada roda, e a aba diz `o config mudou desde a confirmação`.

**As teclas.** `t` roda todos os testes; `a` roda os do arquivo de teste do cursor (nas sub-abas Execução e Lentos); `x` roda só os que falharam na execução mais recente, com os nomes passados ao filtro do runner como texto literal; `c` roda todos com cobertura. `f` filtra a lista, `e` abre no Helix o arquivo do cursor (o de teste, o de código em Cobertura, o `spec.md` em Specs), `n` põe no prompt o pedido dos testes que faltam (na sub-aba Specs), `y` (ou `@`) põe no prompt o nome, o arquivo e a mensagem inteira da falha do cursor, e `r` relê `qualidade/` sem rodar nada. O `claude plugin test` só roda a suíte inteira: `a` e `x` rodam tudo, com aviso.

Roda uma execução por vez no projeto, contando todas as sessões, com no máximo 10 minutos (o script encerra a suíte aos 585 segundos). Enquanto roda, a aba mostra `rodando <runner>…`, e outra tecla de execução não começa nada. Fechar ou recolher o painel não para a execução, e um toast diz como ela terminou. Passado o limite, o runner e os processos filhos dele são encerrados, a execução fica gravada com os testes lidos até ali, e a aba diz `a execução passou de 10 minutos`.

**As sub-abas.** `[` e `]` trocam entre elas.

- **Execução**: `<p> passaram · <f> falharam · <s> pulados · <duração>` e os arquivos de teste, primeiro os que têm falha. `l` abre os testes do arquivo, e o cursor num teste que falhou mostra a primeira linha da falha. Um comando que sai com erro sem resultado mostra `o comando saiu com <código> sem resultado` e as primeiras linhas da saída.
- **Cobertura**: a cobertura de linhas (`72,6% das linhas · +1,2 pp`, comparada com a execução com cobertura anterior só quando o runner e o argv são os mesmos; senão, `sem comparação: o comando mudou`) e os arquivos do menos coberto para o mais, com as linhas sem cobertura do arquivo do cursor. Sem a ferramenta de cobertura, a aba diz o que instalar: xdebug ou pcov (Pest e PHPUnit), `@vitest/coverage-v8`, pytest-cov, cargo-llvm-cov ou llvm-tools. Com uma causa que ela não reconhece, diz `o comando não gravou a cobertura` e mostra o começo da saída.
- **Lentos**: os 10 testes mais lentos da última execução de todos (a com cobertura fica de fora) e, embaixo, os instáveis: os que trocaram de resultado pelo menos duas vezes nas 10 execuções completas mais recentes, com quantas vezes passaram e falharam.
- **Specs**: cada spec principal e cada change ativa do OpenSpec com `<k> de <n> cenários com teste`; `l` lista os sem teste, e o cursor anda por eles. Um cenário tem teste quando o título de algum teste da última execução completa começa com o nome dele. Sem OpenSpec, a sub-aba diz `este projeto não usa OpenSpec`.

**Criar os testes que faltam.** Na sub-aba Specs, `n` (ou o botão `criar <n> testes`, embaixo da linha do cursor) põe no prompt o pedido dos testes, sem enviar: numa spec ou change, os de todos os cenários sem teste, mesmo com o filtro ativo; num cenário, só o dele. Você revisa e envia. O pedido traz o nome e o lugar de cada teste no runner do projeto, e manda escrever só testes: se um falhar porque o código não cumpre a spec, o agente relata, sem corrigir o código nem afrouxar o teste. A contagem muda depois de um `t`.

**Como um teste se liga ao cenário.** Pelo começo do título, sem distinguir maiúsculas, acentos, `_`, espaços nem pontuação. O grupo em que o teste está e o prefixo do runner podem ficar de fora:

| Runner | Liga ao cenário `Lote com filtro` | Como citar o domínio `proxy-http` |
|---|---|---|
| `cargo` | função `lote_com_filtro` | módulo `proxy_http` |
| pytest | `test_lote_com_filtro` | arquivo `test_proxy_http.py` |
| PHPUnit | `test_lote_com_filtro` | arquivo `ProxyHttpTest.php` |
| Go | `t.Run("Lote com filtro", …)` | função `TestProxyHttp` |
| Pest, Vitest, Jest, `claude plugin test` | título `Lote com filtro` (no Pest, também com `it`) | `describe("proxy-http", …)` |

O domínio é a pasta da spec em `openspec/specs/`. Ele só é preciso quando o mesmo nome de cenário existe em mais de uma spec: aí o teste conta só na que ele cita, no nome, no grupo ou no caminho do arquivo. Se não cita nenhuma, não conta, e o cenário diz `há teste com este nome, sem o domínio`. O nome vale antes do caminho. Uma change ativa não muda a contagem das specs principais.

**O histórico.** Cada execução vira um arquivo `qualidade/execucoes/<data-hora>.json`, gravado de uma vez. O painel guarda as 30 execuções mais recentes e apaga as mais antigas, mas nunca a última de todos nem a última com cobertura. Ao abrir a aba, e com `r`, ele lê o histórico de lá; depois de reiniciar o Claude Code, a aba mostra a execução mais recente sem rodar nada. `qualidade/execucoes/` e o `config.json` são versionados; `qualidade/tmp/` fica fora do git.

As execuções guardam as mensagens de falha e o começo da saída dos testes, cortados. Num projeto em que os testes imprimem dados sensíveis, revise `qualidade/execucoes/` antes do commit, ou tire a pasta do git: acrescente `execucoes/` ao `qualidade/.gitignore` e rode `git rm -r --cached qualidade/execucoes`.

## Workbench

O Workbench abre o ec-studio na janela inteira, com duas colunas: a lista da aba atual à esquerda e o item do cursor à direita. Abra por `.` em CODE, por `ctrl+x 7` ou por `/ec-workbench` (`/ec-wb`). O item da direita depende da aba:

- em Arquivos, o preview numerado do arquivo;
- em Diffs, o diff;
- em Specs, o detalhe da change, o documento ou a issue;
- na sub-aba Manual da aba Projeto, o detalhe do item do cursor, inteiro;
- na aba Testes, a mensagem inteira da falha, os testes de um arquivo, a cobertura de um arquivo com as faixas de linhas sem cobertura, os cenários sem teste de uma spec, ou o domínio, o requisito e o `spec.md` de um cenário.

Mover o cursor (`j`, `k`) troca o item da direita. As abas, o cursor, as teclas e o estado são os mesmos da doca. Git e o Resumo da aba Projeto ficam numa coluna só.

`q`, `esc` ou `.` fecham o Workbench e devolvem a conversa, com a doca na mesma aba e no mesmo cursor. O que o Workbench abriu para seguir o cursor é desfeito ao fechar.

Com menos de 100 colunas, a lista fica em cima e o detalhe embaixo. Se o Claude Code não der a tela cheia, o Workbench se desenha no espaço que recebeu, com a linha `sem tela cheia aqui: o Workbench usa o espaço que recebeu`.

## Cores

O painel e a linha de status usam só os nomes de cor do tema do Claude Code (`claude`, `subtle`, `text`, `success`, `warning`, `error`) e três acentos: roxo para git e branch, azul para links e âmbar para avisos. Esses acentos ficam em `hooks/ui-kit.ts`.

O mod continua levando o tema do Omarchy ao Claude Code inteiro (`$.theme.set`) e confere `theme.generation` a cada 2 segundos. Isso muda o tema global, não as cores fixas do painel.

## Teclado

O teclado tem três modos:

- **NORMAL**: o teclado é do prompt. As letras vão para o texto, e o painel só ouve os `ctrl+x <dígito>`.
- **CODE**: o painel tem o teclado. As teclas soltas agem nele e não vão para o prompt; uma tecla sem ação na aba não faz nada. `esc` volta ao NORMAL.
- **INSERT**: um campo do painel tem o teclado (mensagem do commit, nova worktree, filtro, comentário, módulo novo). Nenhuma tecla do mapa age. Enter confirma e volta ao CODE.

O modo aparece na régua, na linha de status (`CODE · ec-studio`, `INSERT · ec-studio`; nada em NORMAL) e no arquivo `$XDG_RUNTIME_DIR/claude-mods/<sessão>/ec-studio.mode`, que outros mods leem.

O rodapé mostra só as teclas que valem ali. Em NORMAL, mostra `ctrl+x 0 entrar · ctrl+x 1-6 abas`. Em CODE, mostra as teclas da aba, depois as comuns, e `0 ajuda` na ponta.

### Pelo prompt (NORMAL)

| Tecla | Faz |
| --- | --- |
| `ctrl+x 0` | abre o painel, se fechado ou recolhido, e entra no CODE |
| `ctrl+x 1` a `ctrl+x 6` | Arquivos, Diffs, Git, Specs, Projeto, Testes. Se a aba está escondida, troca para ela e fica em NORMAL; se já está à mostra, entra no CODE |
| `ctrl+x 7` | abre ou fecha o Workbench |

### Comuns, no CODE

| Tecla | Faz |
| --- | --- |
| `j` / `k` | desce / sobe o cursor (`❯`), dando a volta nas pontas |
| `l` | aciona a linha do cursor (`Enter` também: o foco acompanha o cursor) |
| `h` | volta um nível |
| `g` | vai à primeira linha; na primeira, vai à última |
| `1`–`6` | Arquivos, Diffs, Git, Specs, Projeto, Testes |
| `[` / `]` | sub-aba anterior / seguinte das abas Git, Specs, Projeto e Testes |
| `0` | abre e fecha a ajuda, no lugar da aba: as teclas comuns, as da aba que valem onde o cursor está, as que valem noutras linhas (como `d` num branch remoto ou `v` num arquivo) e as do prompt |
| `-` | recolhe o painel |
| `r` | atualiza |
| `.` | abre ou fecha o Workbench |
| `q` | sai do Workbench (como `esc`) |

### Arquivos e Diffs

| Tecla | Faz |
| --- | --- |
| `f` | filtro: na pasta atual (Arquivos) ou pelo caminho (Diffs) |
| `e` | abre no Helix o arquivo do cursor |
| `y` ou `@` | põe `@<caminho>` no prompt, sem enviar |

### Git

| Tecla | Faz |
| --- | --- |
| `a` / `u` | stage / unstage de tudo |
| `i` | campo da mensagem do commit |
| `m` | gera a mensagem a partir do diff em stage |
| `c` | commit |
| `s` | push |
| `t` | fetch |
| `p` | pull |
| `w` | stash |
| `n` | novo branch; com o cursor na seção Worktrees, nova worktree |
| `b` | troca de branch |
| `v` | merge ou rebase |
| `d` | deleta o branch (dois toques) |
| `x` | descarta (dois toques) |
| `o` | continua a operação interrompida |
| `z` | aborta a operação interrompida, ou remove a worktree do cursor (dois toques) |
| `e` | Helix |
| `y` ou `@` | põe o arquivo no prompt |

Para renomear o branch atual, use a ação `renomear` na linha dele (`l` ou clique).

### CI

Na sub-aba CI da aba Git:

| Tecla | Faz |
| --- | --- |
| `l` | abre o run, o job, ou aciona a linha (baixar, apagar, ligar ou desligar, editar o input) |
| `v` | log do job do cursor |
| `y` | manda o log ao agente (preenche o prompt, sem enviar) |
| `o` | abre no navegador |
| `a` | roda tudo de novo (dois toques) |
| `s` | roda de novo só o que falhou (dois toques) |
| `x` | cancela o run (dois toques) |
| `d` | dispara um workflow; no formulário, dispara (dois toques) |
| `t` | histórico de um workflow |
| `b` | artefatos do run |
| `w` | liga ou desliga workflows (dois toques) |
| `c` | cache do CI (apagar com dois toques) |
| `r` | lê de novo |

### Segurança

Na sub-aba Segurança da aba Git:

| Tecla | Faz |
| --- | --- |
| `l` | abre ou fecha o grupo; num alerta, o detalhe |
| `h` | volta: do detalhe ao alerta, ou fecha o grupo do alerta do cursor |
| `n` | change de correção do grupo, pelo agente de segurança e o `openspec-propose` (preenche o prompt, sem enviar) |
| `o` | abre no navegador (alerta, grupo ou tipo) |
| `t` | filtro por tipo |
| `r` | lê de novo |

### Specs

| Tecla | Faz |
| --- | --- |
| `x` | executa a change |
| `w` | executa a change em outra worktree, numa sessão nova (dois toques com dependência pendente ou worktree já existente) |
| `v` | revisa |
| `y` | valida |
| `z` | arquiva (dois toques) |
| `b` | branch da change |
| `n` | nova change |
| `s` | reconcilia |
| `f` | filtro |
| `e` | Helix |
| `i` | edita |
| `a` | issue nova da change (dois toques para publicar) |

Na sub-aba Issues:

| Tecla | Faz |
| --- | --- |
| `e` | lê a issue e os comentários no Helix |
| `n` | põe no prompt o pedido de change a partir da issue, sem enviar |
| `o` | abre a issue no navegador |
| `c` | comenta |
| `x` | fecha a issue (dois toques) |
| `f` | filtro |
| `l` | abre a change vinculada |
| `a` | issue nova (dois toques para publicar) |
| `m` | problemas do manual técnico, e volta às issues |
| `i` | na lista de problemas, cria as issues dos visíveis sem issue (dois toques) |

### Projeto

Na sub-aba Manual (o Resumo não tem teclas próprias):

| Tecla | Faz |
| --- | --- |
| `u` | põe no prompt o pedido de atualizar o módulo do cursor, ou os desatualizados (~15 min e ~250 mil tokens por módulo) |
| `n` | campo do módulo novo |
| `b` | campo da change do benchmark |
| `c` | sem manual, põe no prompt o pedido de criar o manual |
| `i` | regenera o índice (dois toques) |
| `o` | abre no navegador o módulo, o benchmark ou o índice |
| `r` | lê o manual de novo |

### Testes

| Tecla | Faz |
| --- | --- |
| `t` | roda todos os testes |
| `a` | roda os testes do arquivo do cursor (Execução e Lentos) |
| `x` | roda só os que falharam na última execução |
| `c` | roda todos com cobertura |
| `f` | filtra a lista da sub-aba |
| `e` | abre no Helix o arquivo do cursor |
| `n` | na sub-aba Specs, põe no prompt o pedido dos testes que faltam, sem enviar |
| `y` / `@` | põe no prompt a falha do cursor |
| `r` | relê `qualidade/` |

Nenhuma delas pede dois toques, salvo a primeira execução de um config que o painel não gravou.

### Dois toques

As ações destrutivas, ou que escrevem fora da máquina, pedem a mesma tecla duas vezes. O primeiro toque troca o rótulo para `<ação>? <tecla> de novo`. Qualquer outra tecla, ou 5 segundos sem toque, cancela.

## Atalhos

O `keybindings.example.json` liga os oito acordes `ctrl+x 0` a `ctrl+x 7`. Cada um usa uma ação do Claude Code que só tem efeito em janelas próprias dele, como o diff nativo. Por isso, com uma dessas janelas aberta, a tecla volta ao papel original. `scripts/check-docs.mts` confere que o exemplo e este README batem com o `hooks/tabs.ts`.

Até a 0.7, o Workbench ficava em `ctrl+x 6`. Agora `ctrl+x 6` abre a aba Testes (pela ação `settings:sortByTokens`) e o Workbench passou a `ctrl+x 7` (`settings:periodWeek`). Como o painel segue a ação, não a tecla, um `keybindings.json` antigo continua abrindo o Workbench por `ctrl+x 6` até ser migrado. Para migrar, rode na raiz deste repositório:

```bash
scripts/install-keybindings.sh --prune
```

Ele tira os atalhos que eram só do `ec-ide` e do `ec-spec`, troca `ctrl+x 6` pela aba Testes e liga `ctrl+x 7` ao Workbench, guardando um `.bak`. Com `ctrl+x 7` ocupado por outra ação, não mexe em nenhuma das duas teclas e avisa.
