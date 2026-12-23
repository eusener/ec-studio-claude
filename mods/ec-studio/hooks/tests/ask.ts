// tests/ask.ts: the ask the prompt gets for the tests a spec, a change or one
// scenario lacks (change create-tests-from-specs, D6). Only words: the name
// and the place of each test come from qualidade.py, the same script that
// links a test to its scenario, so the two cannot drift apart.
import type { MissingScenario } from '../../types'

/** Text from the repository's files, on one line, with no `"` and no `@` (it would attach a file). */
const clean = (text: string): string =>
  text
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f-\u009f@]/g, ' ')
    .replace(/"/g, "'")
    .replace(/\s+/g, ' ')
    .trim()

const itemOf = (one: MissingScenario): string => {
  const name = `- "${clean(one.cenario)}": `

  if (one.nome_pedido === '') {
    return `${name}o nome só tem pontuação e não pode ser ligado a um teste neste runner; relate isso em vez de criar o teste`
  }
  const notes = [
    ...(one.repetido_em.length > 0 ? [`o nome se repete em ${one.repetido_em.map(clean).join(', ')}: o lugar é obrigatório`] : []),
    ...(one.sem_dominio ? ['já há teste com este nome, sem o domínio'] : []),
  ]

  return `${name}${one.nome_pedido}${notes.length > 0 ? ` (${notes.join('; ')})` : ''}`
}

/** The ask for the tests of `missing`, one block per domain; it never touches production code. */
export function newTestsAsk(missing: readonly MissingScenario[], runner: string, isCounted: boolean): string {
  const byFile = new Map<string, MissingScenario[]>()

  for (const one of missing) {
    byFile.set(one.arquivo, [...(byFile.get(one.arquivo) ?? []), one])
  }
  const blocks = [...byFile.values()].map(all => {
    const { dominio, arquivo, lugar } = all[0] as MissingScenario

    return [`Domínio ${clean(dominio)} (@${clean(arquivo)}). Lugar dos testes: ${lugar}.`, ...all.map(itemOf)].join('\n')
  })

  return [
    missing.length === 1 ? 'Crie o teste que falta para este cenário do OpenSpec:' : 'Crie os testes que faltam para estes cenários do OpenSpec:',
    ...blocks,
    [
      `A aba Testes liga o teste ao cenário pelo nome (runner ${clean(runner)}). O nome pode continuar depois do pedido, mas tem que começar por ele.`,
      'Siga as convenções do projeto para o resto. Se já houver um lugar para os testes do domínio, use-o, exceto onde o lugar é obrigatório.',
      ...(isCounted ? [] : ['Não há execução completa dos testes: não se sabe quais destes cenários já têm teste.']),
    ].join('\n'),
    [
      '- Antes de criar, procure um teste que já cubra o cenário. Se houver e cobrir só ele, renomeie-o ou mova-o.',
      '- Se um teste cobre vários cenários ou domínios, mantenha-o e crie um para cada cenário pedido.',
      '- Escreva só testes: não altere código de produção.',
      '- Se um teste falhar porque o código não cumpre a spec, deixe-o como a spec pede e relate a divergência.',
      '- Se um cenário não der para testar, relate o motivo, sem criar um teste vazio.',
    ].join('\n'),
    'Ao terminar, rode os testes novos. A contagem muda com `t`, na aba Testes. ',
  ].join('\n\n')
}
