---
change: create-tests-from-specs
created: 2026-12-23
depends_on: []
issues: []
alerts: []
---

# Intent: criar testes a partir dos cenários sem teste

## Pedido original

> [Image #1] adicione opçoes  para criar novos testes baseado na interface de 6 testes, para que fiquem linkados aos seus respectivos dominios

A imagem mostra a aba 6 (Testes), sub-aba Specs, num projeto com o runner `cargo`: nove specs com poucos cenários com teste (`regras · 6 de 31 cenários com teste`), a spec `regras` aberta com a lista `sem teste:` cortada em `… +19 (no Workbench, tudo)`, e a legenda `t a x c`.

Respostas da entrevista (2026-12-23):

- **Alcance:** o domínio inteiro (a linha da spec) e um cenário só (o cursor passa a andar pelos cenários sem teste).
- **Envio:** o pedido vai ao prompt sem enviar. A pessoa revisa, ajusta e envia.
- **Ligação:** pelo nome, como hoje. Quando o mesmo cenário existe em mais de um domínio, o teste também precisa citar o domínio.
- **Cenário que o código não cumpre:** escrever só testes. Se um falhar por divergência entre spec e código, relatar, sem corrigir o código nem afrouxar o teste.

## Problema

A sub-aba Specs mostra quantos cenários não têm teste, mas não oferece nada para resolver: a pessoa copia os nomes à mão, e a lista vem cortada. Um teste criado sem saber a regra do nome não aparece ligado ao domínio.

## Objetivo

Da sub-aba Specs, a pessoa pede os testes que faltam num domínio ou num cenário, e os testes criados passam a contar no domínio certo.

## Fora de escopo

- O painel escrever testes por conta própria, ou enviar o pedido sem a pessoa.
- Corrigir o código de produção para um teste passar.
- Criar testes a partir de Cobertura, Execução ou Lentos.
- Julgar se um teste ligado verifica mesmo o cenário.
- Criar o runner ou a configuração de testes num projeto que não tem.

## Critérios de sucesso

- Com o cursor num domínio ou num cenário sem teste, uma tecla e um botão põem no prompt o pedido dos testes que faltam.
- O pedido diz como nomear os testes no runner do projeto. Um teste com esse nome conta no domínio certo depois de uma execução completa, em todos os runners que a aba conhece.
- Dois domínios com um cenário de mesmo nome não contam mais o mesmo teste sem que ele diga de qual é.
- Todos os cenários sem teste podem ser alcançados na doca, sem abrir o Workbench.

## Premissas e restrições

- "Domínio" é a spec do OpenSpec (`openspec/specs/<domínio>/`). Numa change, é a spec que o delta altera.
- A tecla é `n`, livre na aba Testes e usada para "novo" nas outras abas.
- A contagem só muda depois de uma execução completa (`t` ou `c`).
- Alguns testes de hoje deixam de contar: os que cobrem um cenário de nome repetido sem dizer o domínio. A pessoa aceitou isso. Só specs principais fazem uma spec principal perder contagem; um rascunho de change não.
- Um projeto sem runner reconhecido continua sem sub-abas, como hoje.
