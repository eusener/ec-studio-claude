---
name: qualidade
description: Lê os testes do projeto que a aba Testes do /ec-studio registra em qualidade/ (o resultado da última execução, as falhas, a cobertura por arquivo, os testes lentos e instáveis, e quais cenários do OpenSpec têm teste). Use quando o usuário perguntar o que falhou nos testes, qual arquivo tem menos cobertura, quais testes estão lentos ou instáveis, quais cenários de uma change ainda não têm teste, ou pedir para rodar a suíte como a aba roda.
argument-hint: "[falhas | cobertura | lentos | cenarios <change> | rodar]"
---

# Qualidade

A aba Testes do `/ec-studio` (tecla `6`) guarda cada execução da suíte em `qualidade/`, na raiz do projeto:

| Arquivo | O que é |
|---|---|
| `qualidade/config.json` | o runner, o comando e os argumentos que gravam o resultado e a cobertura |
| `qualidade/execucoes/<carimbo>.json` | uma execução por arquivo, no formato normalizado (testes, estados, tempos, mensagens, cobertura) |
| `qualidade/tmp/` | os arquivos crus do runner e a trava de execução; fora do git |

## Ler

Não leia os JSONs um por um: o script `scripts/qualidade.py` desta skill já junta tudo. Rode sempre o desta skill, pelo caminho completo da pasta que aparece como "Base directory for this skill" quando a skill é carregada (nos exemplos, `<skill>`):

```bash
python3 <skill>/scripts/qualidade.py painel --json --raiz <raiz do projeto>
```

A resposta tem:

- `ultima`: a execução mais recente, com `contagem` e os `testes` (`arquivo`, `nome`, `estado`, `ms`, `mensagem`);
- `cobertura`: o total, a diferença em pp (`diferenca_pp`, só quando o comando é o mesmo) e os `arquivos` do menos coberto para o mais;
- `lentos`: os 10 mais lentos da última execução `todos`, ou `null` sem nenhuma;
- `instaveis`: os testes que trocaram de resultado duas ou mais vezes nas 10 execuções completas mais recentes;
- `specs`: cada spec e change ativa com `total`, `com_teste`, `sem_teste` (os nomes dos cenários sem teste) e `faltam` (os mesmos, cada um com `dominio`, `requisito`, `arquivo` e o teste que o cobriria: `nome_pedido` e `lugar`);
- `rodando`: a execução em andamento, se houver.

Responda pelo que a pergunta pede: as falhas com o arquivo e a primeira linha da mensagem, os arquivos com menos cobertura, ou os cenários sem teste de uma change.

## Criar os testes que faltam

Se o usuário pedir testes para os cenários sem teste, use o `nome_pedido` e o `lugar` de cada entrada de `faltam`: um teste se liga ao cenário pelo começo do título. Com `repetido_em` preenchido, o mesmo nome existe em outro domínio, e o `lugar` é obrigatório, porque é ele que cita o domínio. `sem_dominio` diz que já há um teste com o nome, mas sem o domínio. Escreva só testes: se um falhar porque o código não cumpre a spec, relate a divergência.

## Rodar

Prefira a aba: `t` roda todos, `a` o arquivo do cursor, `x` só os que falharam, `c` com cobertura. Se o usuário pedir para rodar por aqui, use o mesmo script, que grava a execução e a aba a mostra:

```bash
python3 <skill>/scripts/qualidade.py rodar --tipo todos --raiz <raiz do projeto>
```

`--tipo` aceita `todos`, `arquivo` (com `--alvo <arquivo de teste>`), `falhados` e `cobertura`. Uma execução por vez no projeto: com outra em andamento, o script responde `outra execução em andamento neste projeto`.

O comando que roda é o do `qualidade/config.json`. Se ele veio de um repositório de terceiros, mostre o comando ao usuário antes de rodar.
