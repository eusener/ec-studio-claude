import { expect, mock, test } from 'claude-code/testing'

import type { MissingScenario, TestCase, TestRun, TestsPanel } from '../types'
import { newTestsAsk } from '../hooks/tests/ask.js'
import { APPROVED_KEY } from '../hooks/tests/state.js'
import { durationText, ppText, pctText, rangesText } from '../hooks/tests/tab.js'
import { pane, start, world } from './world.js'
import type { Engine, On, World } from './world.js'

type Mounted = Awaited<ReturnType<typeof start>>

// The Testes tab (change testing-tab): the pane mounted on the shared world,
// qualidade.py answered by it. Each test that covers a scenario of the specs
// test-management, studio-modal-keyboard or studio-pane-layout starts its title
// with the scenario's name: the Specs sub-tab links them by that name.

const CONFIG = {
  runner: 'pest',
  formato: 'junit',
  comando: ['vendor/bin/pest'],
  args_resultado: ['--log-junit', '{res}'],
  comando_cobertura: ['vendor/bin/pest'],
  args_cobertura: ['--coverage-clover', '{cov}'],
  formato_cobertura: 'clover',
}
const ARGV = ['vendor/bin/pest', '--log-junit', 'qualidade/tmp/resultado.xml']

const test_ = (arquivo: string, nome: string, estado: TestCase['estado'], ms = 10, mensagem = ''): TestCase => ({ arquivo, nome, id: nome, estado, ms, mensagem })

const LOGIN = 'tests/Feature/LoginTest.php'
const FAILURE = 'Failed asserting that 4 is identical to 5.\nat tests/Feature/LoginTest.php:12\nmais uma linha'

const run = (change: Partial<TestRun> = {}): TestRun => ({
  carimbo: '2026-12-20T10-00-00-000',
  runner: 'pest',
  tipo: 'todos',
  comando: ARGV,
  duracao_ms: 1300,
  saida: 1,
  tempo_esgotado: false,
  saida_inicio: '',
  sem_resultado: false,
  aviso: null,
  testes: [
    ...Array.from({ length: 40 }, (_, at) => test_('tests/Feature/AlphaTest.php', `passa ${at}`, 'passou')),
    test_(LOGIN, 'login com senha errada', 'falhou', 20, FAILURE),
    test_(LOGIN, 'login bloqueado', 'falhou', 20, 'esperava 429'),
  ],
  cobertura: null,
  ...change,
})

const panelOf = (change: Partial<TestsPanel> = {}): TestsPanel => ({
  raiz: '/repo',
  config: CONFIG,
  config_erro: null,
  hash: 'h1',
  detectado: null,
  rodando: null,
  execucoes: 1,
  ultima: run(),
  cobertura: null,
  lentos: [
    { arquivo: LOGIN, nome: 'login lento', ms: 4200 },
    { arquivo: 'tests/Feature/AlphaTest.php', nome: 'passa 1', ms: 900 },
  ],
  lentos_sem_tempo: false,
  instaveis: [],
  specs: { existe: false, completa: false, linhas: [] },
  ...change,
})

type Plan = Record<string, unknown>
type TestsWorld = World & {
  panel: TestsPanel
  /** What `rodar --so-argv` answers, by the line asked. */
  plan: (line: string) => Plan
  /** What `rodar` answers: JSON, or [stdout, exitCode]. */
  result: (line: string) => string | readonly [string, number]
  /** The panel after a run, if it changes. */
  after?: TestsPanel
  detected: Plan
}

const isPainel = (line: string) => line.includes('qualidade.py painel --json')
const isPlan = (line: string) => line.includes('qualidade.py rodar') && line.includes('--so-argv')
const isRun = (line: string) => line.includes('qualidade.py rodar') && !line.includes('--so-argv')
const count = (w: World, is: (line: string) => boolean) => w.ran.filter(argv => is(argv.join(' '))).length
const runs = (w: World) => w.ran.filter(argv => isRun(argv.join(' ')))

/** The world, with qualidade.py answering; the config `h1` approved unless `approved` says otherwise. */
const testsWorld = (on: On, panel: TestsPanel = panelOf(), approved: readonly string[] = ['h1']): TestsWorld => {
  const w = Object.assign(world(on), {
    panel,
    plan: (): Plan => ({ argv: ARGV, hash: 'h1', aviso: null }),
    result: (): string => JSON.stringify(run()),
    detected: { runner: null, config: null, gravado: false, hash: null } as Plan,
  }) as TestsWorld
  mock.store(on, { [APPROVED_KEY]: { '/repo': [...approved] } })
  w.answer = line => {
    if (isPainel(line)) return JSON.stringify(w.panel)
    if (line.includes('qualidade.py detectar')) return JSON.stringify(w.detected)
    if (isPlan(line)) return JSON.stringify(w.plan(line))
    if (isRun(line)) {
      const answered = w.result(line)
      if (w.after !== undefined) w.panel = w.after

      return answered
    }

    return undefined
  }
  on('prompt.read', () => ({ value: { text: '', cursor: 0 } }) as never)

  return w
}

const testsTabOf = async ($: Engine, w: World, columns = 80, isFocused = true) => {
  const ui = await start($, w, isFocused, columns)
  await ui.press({ key: 'tab-tests' })

  return ui
}

const allText = async (ui: Mounted) => (await ui.findAll({ type: 'Text' })).map(one => one.text).join('\n')
const buttonText = async (ui: Pick<Mounted, 'findAll'>, key: string) => (await ui.findAll({ type: 'Button' })).find(one => one.key === key)?.text ?? ''
const keys = async (ui: Mounted) => (await ui.findAll({ type: 'Button' })).map(one => one.key ?? '')

/** j until the cursor is on `key`. */
const cursorTo = async (ui: Mounted, key: string) => {
  for (let step = 0; step < 60; step++) {
    if ((await ui.findAll({ type: 'Button' })).some(one => one.key === key && one.text.startsWith('❯'))) return
    await ui.press({ key: 'key-down' })
  }
  throw new Error(`cursor never reached ${key}`)
}

/** A key of the tab, then the run it scheduled. */
const pressAndRun = async (ui: Mounted, w: World, key: string) => {
  await ui.press({ key })
  await w.clock.advance(1)
}

// ── Detection and config ────────────────────────────────────────────────────

test('Projeto Laravel com Pest: the tab writes the config through detectar --gravar, approves it and shows the command', async ($, on) => {
  const w = testsWorld(on, panelOf({ config: null, hash: null, detectado: 'pest', ultima: null, lentos: null }), [])
  w.detected = { runner: 'pest', config: CONFIG, gravado: true, hash: 'h9' }
  w.answer = (old => (line: string) => {
    if (line.includes('qualidade.py detectar')) {
      w.panel = panelOf({ hash: 'h9', ultima: null, lentos: null })
    }

    return old?.(line)
  })(w.answer)
  const ui = await testsTabOf($, w)

  const detect = w.ran.find(argv => argv.join(' ').includes('qualidade.py detectar'))
  expect(detect?.slice(2)).toEqual(['detectar', '--gravar', '--raiz', '/repo'])
  expect(detect?.[1]).toMatch(/\/skills\/qualidade\/scripts\/qualidade\.py$/)
  const text = await allText(ui)
  expect(text).toContain('Testes · pest')
  expect(text).toContain('vendor/bin/pest --log-junit {res}')
  // What the panel wrote is approved: t runs with no second press.
  w.plan = () => ({ argv: ARGV, hash: 'h9', aviso: null })
  await pressAndRun(ui, w, 'key-tests-all')
  expect(runs(w).length).toBe(1)
  expect(runs(w)[0]).toContain('h9')
  await ui.unmount()
})

test('Nada detectado: nothing is written and the tab says how to start', async ($, on) => {
  const w = testsWorld(on, panelOf({ config: null, hash: null, detectado: null, ultima: null, lentos: null }))
  const ui = await testsTabOf($, w)

  expect(count(w, line => line.includes('qualidade.py detectar'))).toBe(0)
  expect(await allText(ui)).toContain('nenhum runner de testes reconhecido: crie qualidade/config.json com o comando')
  expect(await keys(ui)).not.toContain('key-tests-all')
  await ui.unmount()
})

test('Comando ajustado à mão: t runs what the script built from the config, with the approved hash', async ($, on) => {
  const custom = ['vendor/bin/pest', '--parallel', '--log-junit', 'qualidade/tmp/resultado.xml']
  const w = testsWorld(on, panelOf({ config: { ...CONFIG, comando: ['vendor/bin/pest', '--parallel'] } }))
  w.plan = () => ({ argv: custom, hash: 'h1', aviso: null })
  const ui = await testsTabOf($, w)

  expect(await allText(ui)).toContain('vendor/bin/pest --parallel --log-junit {res}')
  await pressAndRun(ui, w, 'key-tests-all')
  expect(runs(w).length).toBe(1)
  expect(runs(w)[0]?.[0]).toBe('python3')
  expect(runs(w)[0]?.slice(2)).toEqual(['rodar', '--tipo', 'todos', '--hash', 'h1', '--raiz', '/repo'])
  await ui.unmount()
})

test('Config inválido: the tab shows the error and t, a, x and c run nothing', async ($, on) => {
  const w = testsWorld(on, panelOf({ config: null, hash: null, config_erro: 'qualidade/config.json inválido: Expecting value: line 1 column 1 (char 0)' }))
  const ui = await testsTabOf($, w)

  expect(await allText(ui)).toContain('qualidade/config.json inválido: Expecting value: line 1 column 1 (char 0)')
  for (const key of ['key-tests-all', 'key-tests-file', 'key-tests-failed', 'key-tests-coverage']) {
    expect(await keys(ui)).not.toContain(key)
  }
  expect(count(w, isPlan) + count(w, isRun)).toBe(0)
  await ui.unmount()
})

// ── Approval (D10) ──────────────────────────────────────────────────────────

test('Config vindo de um clone: t shows the whole argv and asks for a second press; nothing runs', async ($, on) => {
  const w = testsWorld(on, panelOf(), [])
  const ui = await testsTabOf($, w)

  await pressAndRun(ui, w, 'key-tests-all')
  expect(runs(w).length).toBe(0)
  expect(await allText(ui)).toContain('rodar vendor/bin/pest --log-junit qualidade/tmp/resultado.xml? t de novo confirma')
  expect(await buttonText(ui, 'key-tests-all')).toContain('t de novo roda')
  await ui.unmount()
})

test('Config aprovado: the second t approves the hash and runs; the next t runs with no question', async ($, on) => {
  const w = testsWorld(on, panelOf(), [])
  const ui = await testsTabOf($, w)

  await pressAndRun(ui, w, 'key-tests-all')
  await pressAndRun(ui, w, 'key-tests-all')
  expect(runs(w).length).toBe(1)
  await pressAndRun(ui, w, 'key-tests-all')
  expect(runs(w).length).toBe(2)
  expect(await allText(ui)).not.toContain('de novo confirma')
  await ui.unmount()
})

test('Config editado: a config whose hash changed asks for the two presses again', async ($, on) => {
  const w = testsWorld(on, panelOf())
  w.plan = () => ({ argv: ['vendor/bin/pest', '--outro'], hash: 'h2', aviso: null })
  const ui = await testsTabOf($, w)

  await pressAndRun(ui, w, 'key-tests-all')
  expect(runs(w).length).toBe(0)
  expect(await allText(ui)).toContain('rodar vendor/bin/pest --outro? t de novo confirma')
  await ui.unmount()
})

test('Config mudou depois da confirmação: the script refuses, the tab says so', async ($, on) => {
  const w = testsWorld(on, panelOf())
  w.result = () => JSON.stringify({ erro: 'o config mudou desde a confirmação', motivo: 'config-mudou' })
  const ui = await testsTabOf($, w)

  await pressAndRun(ui, w, 'key-tests-all')
  expect(runs(w).length).toBe(1)
  expect(await allText(ui)).toContain('o config mudou desde a confirmação')
  await ui.unmount()
})

test('Confirmação expirada: a second t after 5 s only arms again', async ($, on) => {
  const w = testsWorld(on, panelOf(), [])
  const ui = await testsTabOf($, w)

  await pressAndRun(ui, w, 'key-tests-all')
  await w.clock.advance(6000)
  expect(await allText(ui)).not.toContain('de novo confirma')
  await pressAndRun(ui, w, 'key-tests-all')
  expect(runs(w).length).toBe(0)
  expect(await allText(ui)).toContain('t de novo confirma')
  await ui.unmount()
})

// ── Running ─────────────────────────────────────────────────────────────────

test('Rodar todos: the tab says rodando pest… and shows the result when it ends', async ($, on) => {
  const w = testsWorld(on, panelOf({ ultima: null, lentos: null }))
  w.after = panelOf()
  const ui = await testsTabOf($, w)

  expect(await allText(ui)).toContain('nenhuma execução ainda')
  await ui.press({ key: 'key-tests-all' })
  expect(await allText(ui)).toContain('rodando pest…')
  await w.clock.advance(1)
  const text = await allText(ui)
  expect(text).not.toContain('rodando pest…')
  expect(text).toContain('40 passaram · 2 falharam · 0 pulados')
  expect(w.toasts.some(one => one.includes('testes: 40 passaram · 2 falharam · 0 pulados'))).toBe(true)
  await ui.unmount()
})

test('t na aba Testes: with the config approved, the suite starts with no confirmation', async ($, on) => {
  const w = testsWorld(on)
  const ui = await testsTabOf($, w)

  await pressAndRun(ui, w, 'key-tests-all')
  expect(runs(w).length).toBe(1)
  expect(await allText(ui)).not.toContain('de novo confirma')
  await ui.unmount()
})

test('Rodar o arquivo do cursor: a on the file, or on a test of it, runs only that file', async ($, on) => {
  const w = testsWorld(on)
  const ui = await testsTabOf($, w)

  await cursorTo(ui, `file:${LOGIN}`)
  await pressAndRun(ui, w, 'key-tests-file')
  expect(runs(w)[0]?.slice(2, 6)).toEqual(['rodar', '--tipo', 'arquivo', '--alvo'])
  expect(runs(w)[0]?.[6]).toBe(LOGIN)

  await ui.press({ key: `file:${LOGIN}` })
  await cursorTo(ui, `test:${LOGIN}::login bloqueado`)
  await pressAndRun(ui, w, 'key-tests-file')
  expect(runs(w)[1]?.[6]).toBe(LOGIN)
  await ui.unmount()
})

test('a fora de um arquivo de teste: in Cobertura and Specs, a runs nothing and says where it works', async ($, on) => {
  const w = testsWorld(on)
  const ui = await testsTabOf($, w)

  for (const sub of ['tsub-coverage', 'tsub-specs']) {
    await ui.press({ key: sub })
    await pressAndRun(ui, w, 'key-tests-file')
    expect(await allText(ui)).toContain('a roda o arquivo de teste do cursor, nas sub-abas Execução e Lentos')
  }
  expect(count(w, isPlan) + count(w, isRun)).toBe(0)
  await ui.unmount()
})

test('Só os que falharam: x runs the failed tests of the latest run', async ($, on) => {
  const w = testsWorld(on)
  const ui = await testsTabOf($, w)

  await pressAndRun(ui, w, 'key-tests-failed')
  expect(runs(w)[0]?.slice(2, 5)).toEqual(['rodar', '--tipo', 'falhados'])
  await ui.unmount()
})

test('x sem falhas: nothing runs, and the tab says why', async ($, on) => {
  const w = testsWorld(on)
  w.plan = () => ({ erro: 'nenhum teste falhou na última execução', motivo: 'sem-falhas' })
  const ui = await testsTabOf($, w)

  await pressAndRun(ui, w, 'key-tests-failed')
  expect(runs(w).length).toBe(0)
  expect(await allText(ui)).toContain('nenhum teste falhou na última execução')
  await ui.unmount()
})

test('Runner que só roda tudo: a and x with claude-plugin run the suite, and the tab warns', async ($, on) => {
  const w = testsWorld(on, panelOf({ config: { ...CONFIG, runner: 'claude-plugin', formato: 'bun-texto' } }))
  w.plan = () => ({ argv: ['claude', 'plugin', 'test'], hash: 'h1', aviso: 'o claude plugin test roda a suíte inteira' })
  w.result = () => JSON.stringify(run({ aviso: 'o claude plugin test roda a suíte inteira' }))
  const ui = await testsTabOf($, w)

  await pressAndRun(ui, w, 'key-tests-failed')
  expect(runs(w).length).toBe(1)
  expect(await allText(ui)).toContain('o claude plugin test roda a suíte inteira')
  await ui.unmount()
})

test('Tecla durante uma execução: a second t starts nothing', async ($, on) => {
  const w = testsWorld(on)
  const ui = await testsTabOf($, w)

  await ui.press({ key: 'key-tests-all' })
  await ui.press({ key: 'key-tests-all' })
  await ui.press({ key: 'key-tests-coverage' })
  await w.clock.advance(1)
  expect(runs(w).length).toBe(1)
  expect(count(w, isPlan)).toBe(1)
  await ui.unmount()
})

test('Execução de outra sessão: the lock on disk shows the run, t runs nothing, and the panel is read every 5 s', async ($, on) => {
  const w = testsWorld(on, panelOf({ rodando: { argv: ARGV, desde: 1 } }))
  const ui = await testsTabOf($, w)

  expect(await allText(ui)).toContain('rodando pest…')
  await pressAndRun(ui, w, 'key-tests-all')
  expect(count(w, isPlan) + count(w, isRun)).toBe(0)
  expect(await allText(ui)).toContain('outra execução em andamento neste projeto')

  const before = count(w, isPainel)
  w.panel = panelOf()
  await w.clock.advance(5000)
  expect(count(w, isPainel)).toBe(before + 1)
  expect(await allText(ui)).not.toContain('rodando pest…')
  // The lock is gone: no more reads on the clock.
  await w.clock.advance(5000)
  expect(count(w, isPainel)).toBe(before + 1)
  await ui.unmount()
})

test('Painel fechado durante a execução: the result shows when the pane comes back', async ($, on) => {
  const w = testsWorld(on, panelOf({ ultima: null, lentos: null }))
  w.after = panelOf()
  const ui = await testsTabOf($, w)

  await ui.press({ key: 'key-tests-all' })
  await ui.unmount()
  await w.clock.advance(1)
  const again = await $.ui.mount(pane(true, 80))
  expect(await allText(again)).toContain('40 passaram · 2 falharam · 0 pulados')
  await again.unmount()
})

test('Tempo esgotado: a run cut by the engine, or by the script, says it passed 10 minutes', async ($, on) => {
  const w = testsWorld(on)
  w.result = () => ['process timed out after 630000 ms', -1] as const
  const ui = await testsTabOf($, w)

  await pressAndRun(ui, w, 'key-tests-all')
  expect(await allText(ui)).toContain('a execução passou de 10 minutos')

  w.result = () => JSON.stringify(run({ tempo_esgotado: true }))
  w.after = panelOf({ ultima: run({ tempo_esgotado: true }) })
  await pressAndRun(ui, w, 'key-tests-all')
  expect(await allText(ui)).toContain('a execução passou de 10 minutos')
  await ui.unmount()
})

// ── What a run shows ────────────────────────────────────────────────────────

test('Suíte com falha: the summary line, and the file with failures first', async ($, on) => {
  const w = testsWorld(on)
  const ui = await testsTabOf($, w)

  expect(await allText(ui)).toContain('40 passaram · 2 falharam · 0 pulados · 1,3 s')
  const rows = (await keys(ui)).filter(key => key.startsWith('file:'))
  expect(rows).toEqual([`file:${LOGIN}`, 'file:tests/Feature/AlphaTest.php'])
  // l opens the file's tests; the cursor on a failure shows its first line.
  await ui.press({ key: `file:${LOGIN}` })
  await cursorTo(ui, `test:${LOGIN}::login com senha errada`)
  const text = await allText(ui)
  expect(text).toContain('Failed asserting that 4 is identical to 5.')
  expect(text).not.toContain('mais uma linha')
  await ui.unmount()
})

test('Comando quebrado: exit 255 with no result shows the exit and the first lines', async ($, on) => {
  const w = testsWorld(on, panelOf({ ultima: run({ saida: 255, sem_resultado: true, testes: [], saida_inicio: 'PHP Fatal error: x\nStack trace' }) }))
  const ui = await testsTabOf($, w)

  const text = await allText(ui)
  expect(text).toContain('o comando saiu com 255 sem resultado')
  expect(text).toContain('PHP Fatal error: x')
  expect(text).toContain('Stack trace')
  await ui.unmount()
})

test('y numa falha: the prompt gets the test, its file and the whole message', async ($, on) => {
  const w = testsWorld(on)
  const ui = await testsTabOf($, w)

  await ui.press({ key: `file:${LOGIN}` })
  await cursorTo(ui, `test:${LOGIN}::login com senha errada`)
  await ui.press({ key: 'key-agent' })
  const asked = w.filled.at(-1)?.text ?? ''
  expect(asked).toContain('"login com senha errada"')
  expect(asked).toContain(`@${LOGIN}`)
  expect(asked).toContain(FAILURE)
  expect(asked).toContain('Ache a causa e corrija.')
  await ui.unmount()
})

// ── Coverage ────────────────────────────────────────────────────────────────

const COVERAGE = {
  carimbo: '2026-12-20T10-05-00-000',
  total: 72.6,
  dica: null,
  arquivos: [
    { arquivo: 'app/Http/Login.php', pct: 40, sem_cobertura: [[13, 13], [20, 25]] as [number, number][] },
    { arquivo: 'app/Models/User.php', pct: 95.5, sem_cobertura: [] },
  ],
  diferenca_pp: 1.2,
  comparavel: true,
  saida_inicio: '',
}

test('Cobertura com histórico: the total with a comma and the difference in pp; files from the least covered', async ($, on) => {
  const w = testsWorld(on, panelOf({ cobertura: COVERAGE }))
  const ui = await testsTabOf($, w)

  await ui.press({ key: 'tsub-coverage' })
  expect(await allText(ui)).toContain('72,6% das linhas · +1,2 pp')
  expect((await keys(ui)).filter(key => key.startsWith('cov:'))).toEqual(['cov:app/Http/Login.php', 'cov:app/Models/User.php'])
  await cursorTo(ui, 'cov:app/Http/Login.php')
  expect(await allText(ui)).toContain('linhas sem cobertura: 13, 20–25')
  await ui.unmount()
})

test('Comando de cobertura mudou: only the total, with sem comparação', async ($, on) => {
  const w = testsWorld(on, panelOf({ cobertura: { ...COVERAGE, diferenca_pp: null, comparavel: false } }))
  const ui = await testsTabOf($, w)

  await ui.press({ key: 'tsub-coverage' })
  const text = await allText(ui)
  expect(text).toContain('72,6% das linhas · sem comparação: o comando mudou')
  expect(text).not.toContain(' pp')
  await ui.unmount()
})

test('Sem ferramenta de cobertura: the hint shows in Cobertura, and the run shows in Execução', async ($, on) => {
  const hint = 'cobertura indisponível: instale xdebug ou pcov'
  const w = testsWorld(on, panelOf({ cobertura: { ...COVERAGE, total: null, dica: hint, arquivos: [], diferenca_pp: null, comparavel: null, saida_inicio: 'No code coverage driver available' } }))
  const ui = await testsTabOf($, w)

  expect(await allText(ui)).toContain('40 passaram · 2 falharam')
  await ui.press({ key: 'tsub-coverage' })
  const text = await allText(ui)
  expect(text).toContain(hint)
  expect(text).not.toContain('No code coverage driver available')
  await ui.unmount()
})

test('Runner sem cobertura: c runs nothing and says why', async ($, on) => {
  const w = testsWorld(on, panelOf({ config: { ...CONFIG, runner: 'claude-plugin', comando_cobertura: null } }))
  w.plan = () => ({ erro: 'cobertura indisponível: o claude plugin test não mede cobertura', motivo: 'sem-cobertura' })
  const ui = await testsTabOf($, w)

  await ui.press({ key: 'tsub-coverage' })
  await pressAndRun(ui, w, 'key-tests-coverage')
  expect(runs(w).length).toBe(0)
  expect(await allText(ui)).toContain('cobertura indisponível: o claude plugin test não mede cobertura')
  await ui.unmount()
})

test('Causa desconhecida: the command wrote no coverage; the first lines of its output show', async ($, on) => {
  const w = testsWorld(on, panelOf({ cobertura: { ...COVERAGE, total: null, dica: 'o comando não gravou a cobertura', arquivos: [], diferenca_pp: null, comparavel: null, saida_inicio: 'algo estranho\nna saída' } }))
  const ui = await testsTabOf($, w)

  await ui.press({ key: 'tsub-coverage' })
  const text = await allText(ui)
  expect(text).toContain('o comando não gravou a cobertura')
  expect(text).toContain('algo estranho')
  await ui.unmount()
})

test('e na sub-aba Cobertura: e opens the code file of the cursor in Helix', async ($, on) => {
  const w = testsWorld(on, panelOf({ cobertura: COVERAGE }))
  const ui = await testsTabOf($, w)

  await ui.press({ key: 'tsub-coverage' })
  await cursorTo(ui, 'cov:app/Http/Login.php')
  w.ran.length = 0
  await ui.press({ key: 'key-helix' })
  expect(w.ran.some(argv => argv.join(' ').includes("hx '/repo/app/Http/Login.php'"))).toBe(true)
  await ui.unmount()
})

// ── Lentos, instáveis, Specs ────────────────────────────────────────────────

test('Os mais lentos: the 4,2 s test comes first', async ($, on) => {
  const w = testsWorld(on)
  const ui = await testsTabOf($, w)

  await ui.press({ key: 'tsub-slow' })
  expect((await keys(ui)).filter(key => key.startsWith('slow:'))).toEqual(['slow:0', 'slow:1'])
  expect(await buttonText(ui, 'slow:0')).toContain('4,2 s login lento')
  await ui.unmount()
})

test('Sem execução completa: Lentos says no full run yet', async ($, on) => {
  const w = testsWorld(on, panelOf({ lentos: null }))
  const ui = await testsTabOf($, w)

  await ui.press({ key: 'tsub-slow' })
  expect(await allText(ui)).toContain('nenhuma execução completa ainda: t roda todos os testes')
  await ui.unmount()
})

test('Runner sem tempo por teste: Lentos says so, and the unstable ones stay below', async ($, on) => {
  const w = testsWorld(on, panelOf({ lentos: [], lentos_sem_tempo: true, instaveis: [{ arquivo: 'src/calc.rs', nome: 'calc::tests::soma', passou: 7, falhou: 3 }] }))
  const ui = await testsTabOf($, w)

  await ui.press({ key: 'tsub-slow' })
  expect(await allText(ui)).toContain('o runner não informa o tempo de cada teste')
  expect(await buttonText(ui, 'flaky:0')).toContain('calc::tests::soma · 7 passaram · 3 falharam')
  await ui.unmount()
})

test('Teste que alterna: it shows among the unstable with 7 passaram · 3 falharam', async ($, on) => {
  const w = testsWorld(on, panelOf({ instaveis: [{ arquivo: 'tests/Feature/MailTest.php', nome: 'envia o e-mail', passou: 7, falhou: 3 }] }))
  const ui = await testsTabOf($, w)

  await ui.press({ key: 'tsub-slow' })
  expect(await buttonText(ui, 'flaky:0')).toContain('envia o e-mail · 7 passaram · 3 falharam')
  await ui.unmount()
})

const REGRAS = 'openspec/specs/regras/spec.md'

/** A scenario with no test, as qualidade.py describes it for cargo. */
const missing = (cenario: string, change: Partial<MissingScenario> = {}): MissingScenario => ({
  cenario,
  dominio: 'regras',
  requisito: 'Regras do projeto',
  arquivo: REGRAS,
  repetido_em: [],
  sem_dominio: false,
  nome_pedido: `função \`${cenario.toLowerCase().replace(/ /g, '_')}\``,
  lugar: 'módulo `regras`',
  ...change,
})

type SpecLine = TestsPanel['specs']['linhas'][number]
const specLine = (nome: string, total: number, faltam: MissingScenario[], change: Partial<SpecLine> = {}): SpecLine => ({
  tipo: 'spec',
  nome,
  arquivo: `openspec/specs/${nome}/spec.md`,
  total,
  com_teste: total - faltam.length,
  sem_teste: faltam.map(one => one.cenario),
  faltam,
  ...change,
})
const specsOf = (...linhas: SpecLine[]): Partial<TestsPanel> => ({ specs: { existe: true, completa: linhas.every(one => one.com_teste !== null), linhas } })

const EXPORT = { dominio: 'export', arquivo: 'openspec/changes/add-export/specs/export/spec.md', lugar: 'módulo `export`' }
const LISTA = { dominio: 'lista', arquivo: 'openspec/changes/add-export/specs/lista/spec.md', lugar: 'módulo `lista`' }

const SPECS: TestsPanel['specs'] = {
  existe: true,
  completa: true,
  linhas: [
    { tipo: 'spec', nome: 'github-issues', arquivo: 'openspec/specs/github-issues/spec.md', total: 2, com_teste: 2, sem_teste: [], faltam: [] },
    { tipo: 'change', nome: 'add-export', arquivo: 'openspec/changes/add-export/specs/export/spec.md', total: 5, com_teste: 3, sem_teste: ['Exporta vazio', 'Filtra datas'], faltam: [missing('Exporta vazio', EXPORT), missing('Filtra datas', LISTA)] },
  ],
}

test('Change com cenários sem teste: 3 de 5, and l lists the 2 missing', async ($, on) => {
  const w = testsWorld(on, panelOf({ specs: SPECS }))
  const ui = await testsTabOf($, w)

  await ui.press({ key: 'tsub-specs' })
  expect(await buttonText(ui, 'spec:change:add-export')).toContain('add-export · 3 de 5 cenários com teste')
  expect(await allText(ui)).not.toContain('Filtra datas')
  await ui.press({ key: 'spec:change:add-export' })
  const text = await allText(ui)
  expect(text).toContain('Exporta vazio')
  expect(text).toContain('Filtra datas')
  await ui.unmount()
})

test('Cenário pelo nome do teste: a spec whose scenarios all have a test reads k de k', async ($, on) => {
  const w = testsWorld(on, panelOf({ specs: SPECS }))
  const ui = await testsTabOf($, w)

  await ui.press({ key: 'tsub-specs' })
  expect(await buttonText(ui, 'spec:spec:github-issues')).toContain('github-issues · 2 de 2 cenários com teste')
  await ui.unmount()
})

const TWENTY_FIVE = Array.from({ length: 25 }, (_, at) => missing(`Cenário ${at + 1}`))
const REGRAS_KEY = 'spec:spec:regras'
const cen = (cenario: string, dominio = 'regras', owner = 'spec:regras') => `cen:${owner}|${dominio}|${cenario}`

/** The Specs sub-tab, the cursor on `key` (its spec opened first for a scenario). */
const specsTabOf = async ($: Engine, w: World, key: string, open?: string) => {
  const ui = await testsTabOf($, w)
  await ui.press({ key: 'tsub-specs' })
  if (open !== undefined) await ui.press({ key: open })
  await cursorTo(ui, key)

  return ui
}

test('Lista longa na doca: the cursor reaches the 25 scenarios, past the 8 lines of a detail', async ($, on) => {
  const w = testsWorld(on, panelOf(specsOf(specLine('regras', 31, TWENTY_FIVE))))
  const ui = await specsTabOf($, w, cen('Cenário 25'), REGRAS_KEY)

  expect((await keys(ui)).filter(key => key.startsWith('cen:'))).toHaveLength(25)
  expect(await allText(ui)).not.toContain('no Workbench, tudo')
  await ui.press({ key: 'key-back' })
  expect((await keys(ui)).filter(key => key.startsWith('cen:'))).toHaveLength(0)
  expect(await buttonText(ui, REGRAS_KEY)).toMatch(/^❯/)
  await ui.unmount()
})

test('the cursor stays on its scenario after r, even when the ones before it got a test', async ($, on) => {
  const w = testsWorld(on, panelOf(specsOf(specLine('regras', 31, TWENTY_FIVE))))
  const ui = await specsTabOf($, w, cen('Cenário 7'), REGRAS_KEY)

  w.panel = panelOf(specsOf(specLine('regras', 31, TWENTY_FIVE.slice(4))))
  await ui.press({ key: 'refresh' })
  expect(await buttonText(ui, cen('Cenário 7'))).toMatch(/^❯/)
  await ui.unmount()
})

test('Filtro pelo cenário: the spec and only its scenarios that match, open or closed', async ($, on) => {
  const regras = specLine('regras', 5, [missing('Asterisco no fim'), missing('Regra nova'), missing('Asterisco no meio')])
  const w = testsWorld(on, panelOf(specsOf(regras, specLine('proxy', 1, [missing('Porta', { dominio: 'proxy' })]))))
  const ui = await specsTabOf($, w, REGRAS_KEY)
  const rows = async () => (await keys(ui)).filter(key => /^(spec|cen):/.test(key))

  await ui.press({ key: 'key-filter' })
  await ui.input({ key: 'filter', text: 'asterisco' } as never)
  expect(await rows()).toEqual([REGRAS_KEY])
  await ui.press({ key: REGRAS_KEY })
  expect(await rows()).toEqual([REGRAS_KEY, cen('Asterisco no fim'), cen('Asterisco no meio')])

  // Pedido com o filtro ativo: the ask still has the three.
  await ui.press({ key: 'key-new-tests' })
  expect(w.filled.at(-1)?.text).toContain('"Regra nova"')
  await ui.unmount()
})

test('Testes de um domínio: n fills the prompt with the spec.md and the 25 scenarios, and submits nothing', async ($, on) => {
  const w = testsWorld(on, panelOf(specsOf(specLine('regras', 31, TWENTY_FIVE))))
  const ui = await specsTabOf($, w, REGRAS_KEY)

  await ui.press({ key: 'key-new-tests' })
  const asked = w.filled.at(-1)
  expect(asked?.text).toContain(`@${REGRAS}`)
  for (const one of TWENTY_FIVE) expect(asked?.text).toContain(`- "${one.cenario}": ${one.nome_pedido}`)
  // Inserted at the caret: what was typed there stays.
  expect(asked?.mode).toBe('insert')
  expect(w.submitted).toEqual([])
  await ui.unmount()
})

test('Teste de um cenário: n on it asks for that one only', async ($, on) => {
  const w = testsWorld(on, panelOf(specsOf(specLine('regras', 3, [missing('Regra nova'), missing('Regra desligada')]))))
  const ui = await specsTabOf($, w, cen('Regra nova'), REGRAS_KEY)

  expect(await buttonText(ui, 'act-new-tests')).toBe('criar o teste')
  await ui.press({ key: 'key-new-tests' })
  expect(w.filled.at(-1)?.text).toContain('Domínio regras')
  expect(w.filled.at(-1)?.text).toContain('"Regra nova"')
  expect(w.filled.at(-1)?.text).not.toContain('Regra desligada')
  expect(w.submitted).toEqual([])
  await ui.unmount()
})

test('Testes de uma change: the ask groups the scenarios by domain, each with the spec.md of the change', async ($, on) => {
  const w = testsWorld(on, panelOf({ specs: SPECS }))
  const ui = await specsTabOf($, w, 'spec:change:add-export', 'spec:change:add-export')

  expect(await buttonText(ui, cen('Filtra datas', 'lista', 'change:add-export'))).toContain('Filtra datas · lista')
  await ui.press({ key: 'act-new-tests' })
  const asked = w.filled.at(-1)?.text ?? ''
  expect(asked).toContain(`Domínio export (@${EXPORT.arquivo}). Lugar dos testes: módulo \`export\`.\n- "Exporta vazio"`)
  expect(asked).toContain(`Domínio lista (@${LISTA.arquivo}). Lugar dos testes: módulo \`lista\`.\n- "Filtra datas"`)
  expect(w.submitted).toEqual([])
  await ui.unmount()
})

test('Nada a criar: a spec with every scenario tested, or with none, only says so', async ($, on) => {
  const w = testsWorld(on, panelOf(specsOf(specLine('regras', 4, []), specLine('vazia', 0, []))))
  const ui = await specsTabOf($, w, REGRAS_KEY)

  for (const key of [REGRAS_KEY, 'spec:spec:vazia']) {
    await cursorTo(ui, key)
    expect(await keys(ui)).not.toContain('act-new-tests')
    await ui.press({ key: 'key-new-tests' })
    expect(await allText(ui)).toContain('nenhum cenário sem teste')
  }
  expect(w.filled).toEqual([])
  await ui.unmount()
})

test('Botão criar testes: it counts them under the cursor, and does what n does', async ($, on) => {
  const w = testsWorld(on, panelOf(specsOf(specLine('regras', 31, TWENTY_FIVE), specLine('proxy', 2, [missing('Porta')]))))
  const ui = await specsTabOf($, w, REGRAS_KEY)

  expect(await buttonText(ui, 'act-new-tests')).toBe('criar 25 testes')
  // First in the legend: a narrow dock cuts the last ones.
  const drawn = await keys(ui)
  expect(drawn.indexOf('key-new-tests')).toBeLessThan(drawn.indexOf('key-tests-all'))
  await ui.press({ key: 'act-new-tests' })
  await ui.press({ key: 'key-new-tests' })
  expect(w.filled).toHaveLength(2)
  expect(w.filled[0]?.text).toBe(w.filled[1]?.text)
  await cursorTo(ui, 'spec:spec:proxy')
  expect(await buttonText(ui, 'act-new-tests')).toBe('criar o teste')
  await ui.unmount()
})

test('Cenário repetido sem o domínio: the scenario says so, and its spec counts them', async ($, on) => {
  const inicio = missing('Início', { repetido_em: ['proxy-http'], sem_dominio: true })
  const w = testsWorld(on, panelOf(specsOf(specLine('regras', 3, [inicio, missing('Fim')]))))
  const ui = await specsTabOf($, w, REGRAS_KEY, REGRAS_KEY)

  expect(await buttonText(ui, cen('Início'))).toContain('Início · há teste com este nome, sem o domínio')
  expect(await buttonText(ui, cen('Fim'))).not.toContain('sem o domínio')
  expect(await allText(ui)).toContain('1 com teste sem o domínio')
  await ui.unmount()
})

test('Pedido sem execução completa: every scenario, and the ask says nobody knows which have a test', async ($, on) => {
  const w = testsWorld(on, panelOf(specsOf(specLine('regras', 2, [missing('Um'), missing('Dois')], { com_teste: null }))))
  const ui = await specsTabOf($, w, REGRAS_KEY, REGRAS_KEY)

  expect(await allText(ui)).toContain('nenhuma execução completa ainda')
  expect(await keys(ui)).toContain(cen('Dois'))
  await ui.press({ key: 'key-new-tests' })
  expect(w.filled.at(-1)?.text).toContain('não se sabe quais destes cenários já têm teste')
  await ui.unmount()
})

test('e on a scenario of a change opens the spec.md of its delta', async ($, on) => {
  const w = testsWorld(on, panelOf({ specs: SPECS }))
  const ui = await specsTabOf($, w, cen('Filtra datas', 'lista', 'change:add-export'), 'spec:change:add-export')

  await ui.press({ key: 'key-helix' })
  expect(w.ran.some(argv => argv.join(' ').includes(`hx '/repo/${LISTA.arquivo}'`))).toBe(true)
  await ui.unmount()
})

test('n fora da sub-aba Specs: no key, no legend, nothing in the prompt', async ($, on) => {
  const w = testsWorld(on, panelOf(specsOf(specLine('regras', 2, [missing('Um')]))))
  const ui = await specsTabOf($, w, REGRAS_KEY)

  expect(await keys(ui)).toContain('key-new-tests')
  for (const sub of ['run', 'coverage', 'slow']) {
    await ui.press({ key: `tsub-${sub}` })
    expect(await keys(ui)).not.toContain('key-new-tests')
    expect(await keys(ui)).not.toContain('act-new-tests')
  }
  await ui.unmount()
})

test('a prompt that takes no text now says so', async ($, on) => {
  const w = testsWorld(on, panelOf(specsOf(specLine('regras', 2, [missing('Um')]))))
  w.isPromptBusy = true
  const ui = await specsTabOf($, w, REGRAS_KEY)

  await ui.press({ key: 'key-new-tests' })
  expect(w.toasts.join()).toContain('O prompt não pôde receber o texto agora')
  await ui.unmount()
})

test('Cenário no Workbench: the right column shows its domain, requirement and spec.md, and n works there', async ($, on) => {
  const w = testsWorld(on, panelOf(specsOf(specLine('regras', 3, [missing('Regra nova'), missing('Outra')]))))
  const ui = await specsTabOf($, w, cen('Regra nova'), REGRAS_KEY)
  await ui.press({ key: 'key-workbench' })
  await ui.unmount()

  const wb = await $.ui.mount({ ...pane(true, 140), requestId: 'ec-studio-wb', props: { ...pane(true, 140).props, title: 'ec-studio · Workbench', placement: 'full' } } as never)
  const right = (await wb.find({ key: 'wb-detail' }))?.text ?? ''
  for (const text of ['Regra nova', 'domínio: regras', 'requisito: Regras do projeto', REGRAS]) expect(right).toContain(text)
  expect(await buttonText(wb, 'act-new-tests')).toBe('criar o teste')
  await wb.press({ key: 'key-back' })
  expect(await buttonText(wb, 'act-new-tests')).toBe('criar 2 testes')
  await wb.press({ key: 'key-new-tests' })
  expect(w.filled.at(-1)?.text).toContain('"Outra"')
  await wb.unmount()
})

// ── The ask, whole (D6) ─────────────────────────────────────────────────────

test('the ask says how the link works and the orders of the spec', () => {
  const asked = newTestsAsk([missing('Regra nova'), missing('Fim')], 'cargo', true)

  for (const text of [
    'Crie os testes que faltam para estes cenários do OpenSpec:',
    '(runner cargo)',
    'procure um teste que já cubra o cenário. Se houver e cobrir só ele, renomeie-o',
    'Se um teste cobre vários cenários ou domínios, mantenha-o',
    'não altere código de produção',
    'relate a divergência',
    'sem criar um teste vazio',
  ]) {
    expect(asked).toContain(text)
  }
  expect(asked).not.toContain('Não há execução completa')
  expect(newTestsAsk([missing('Regra nova')], 'cargo', true)).toContain('Crie o teste que falta para este cenário do OpenSpec:')
})

test('Cenário repetido no pedido: it names the other domain and makes the place mandatory', () => {
  const asked = newTestsAsk([missing('Início', { repetido_em: ['proxy-http'] }), missing('Fim', { repetido_em: ['eventos'], sem_dominio: true })], 'cargo', true)

  expect(asked).toContain('Lugar dos testes: módulo `regras`')
  expect(asked).toMatch(/"Início": .* \(o nome se repete em proxy-http: o lugar é obrigatório\)$/m)
  expect(asked).toMatch(/"Fim": .* \(o nome se repete em eventos: o lugar é obrigatório; já há teste com este nome, sem o domínio\)$/m)
})

test('Nome de cenário com arroba: no @, no quote and no line break from a name; only the spec.md is attached', () => {
  const asked = newTestsAsk([missing('Lê @src/main.rs "agora"\ne depois', { nome_pedido: 'função `le`' })], 'cargo', true)

  expect(asked).toContain(`- "Lê src/main.rs 'agora' e depois": função \`le\``)
  expect(asked.match(/@/g)).toHaveLength(1)
})

test('a scenario of punctuation only has no possible name: the ask says it cannot be linked', () => {
  expect(newTestsAsk([missing('???', { nome_pedido: '' })], 'cargo', true)).toContain('"???": o nome só tem pontuação e não pode ser ligado')
})

test('Projeto sem OpenSpec: the Specs sub-tab says so', async ($, on) => {
  const w = testsWorld(on)
  const ui = await testsTabOf($, w)

  await ui.press({ key: 'tsub-specs' })
  expect(await allText(ui)).toContain('este projeto não usa OpenSpec')
  await ui.unmount()
})

// ── History, filter, Workbench ──────────────────────────────────────────────

test('Aba aberta depois de reiniciar: the latest run shows, read from qualidade/, with nothing run', async ($, on) => {
  const w = testsWorld(on)
  const ui = await testsTabOf($, w)
  await ui.unmount()

  const before = count(w, isPainel)
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  await w.clock.advance(1)
  expect(count(w, isPainel)).toBeGreaterThan(before)
  const again = await $.ui.mount(pane(true, 80))
  expect(await allText(again)).toContain('40 passaram · 2 falharam · 0 pulados')
  expect(count(w, isRun) + count(w, isPlan)).toBe(0)
  await again.unmount()
})

test('r reads qualidade/ again; f filters the list', async ($, on) => {
  const w = testsWorld(on)
  const ui = await testsTabOf($, w)

  const before = count(w, isPainel)
  await ui.press({ key: 'refresh' })
  expect(count(w, isPainel)).toBe(before + 1)

  await ui.press({ key: 'key-filter' })
  await ui.input({ key: 'filter', text: 'Alpha' } as never)
  expect((await keys(ui)).filter(key => key.startsWith('file:'))).toEqual(['file:tests/Feature/AlphaTest.php'])
  await ui.unmount()
})

test('Falha no Workbench: the right column shows the whole message of the failed test', async ($, on) => {
  const w = testsWorld(on)
  const ui = await testsTabOf($, w)
  await ui.press({ key: `file:${LOGIN}` })
  await cursorTo(ui, `test:${LOGIN}::login com senha errada`)
  await ui.press({ key: 'key-workbench' })
  await ui.unmount()

  const wb = await $.ui.mount({ ...pane(true, 140), requestId: 'ec-studio-wb', props: { ...pane(true, 140).props, title: 'ec-studio · Workbench', placement: 'full' } } as never)
  const right = await wb.find({ key: 'wb-detail' })
  expect(right?.text).toContain('Failed asserting that 4 is identical to 5.')
  expect(right?.text).toContain('mais uma linha')
  expect((await wb.find({ key: 'wb-list' }))?.text).toContain('login com senha errada')
  await wb.unmount()
})

// ── Keys and chords (studio-modal-keyboard, studio-pane-layout) ─────────────

test('Tecla 6 no CODE: from the Git tab, 6 goes to Testes and stays in CODE', async ($, on) => {
  const w = testsWorld(on)
  const ui = await start($, w, true, 80)
  await ui.press({ key: 'tab-git' })

  const six = (await ui.findAll({ type: 'Button' })).find(one => (one.props as { hotkey?: string }).hotkey === '6')
  expect(six?.key).toBe('tab-tests')
  await ui.press({ key: 'tab-tests' })
  expect(await keys(ui)).toContain('key-tests-all')
  expect(w.isFocused).toBe(true)
  await ui.unmount()
})

test('Aba escondida: with Arquivos on show, ctrl+x 3 goes to Git and leaves the focus in the prompt', async ($, on) => {
  const w = testsWorld(on)
  const ui = await start($, w, false, 80)

  expect(await keys(ui)).not.toContain('commit')
  await ui.press({ key: 'tab-git' })
  expect(await keys(ui)).toContain('commit')
  expect(w.isFocused).toBe(false)
  await ui.unmount()
})

test('Aba à mostra: with Git on show, ctrl+x 3 enters CODE on Git', async ($, on) => {
  const w = testsWorld(on)
  const ui = await start($, w, false, 80)

  await ui.press({ key: 'tab-git' })
  await ui.press({ key: 'tab-git' })
  expect(w.isFocused).toBe(true)
  await ui.unmount()
})

test('Aba Testes pelo prompt: ctrl+x 6 (settings:sortByTokens) shows Testes and leaves the focus in the prompt', async ($, on) => {
  const w = testsWorld(on)
  const ui = await start($, w, false, 80)

  const tab = (await ui.findAll({ type: 'Button' })).find(one => one.key === 'tab-tests')
  expect((tab?.props as { action?: string }).action).toBe('settings:sortByTokens')
  await ui.press({ key: 'tab-tests' })
  expect(await allText(ui)).toContain('40 passaram')
  expect(w.isFocused).toBe(false)
  await ui.unmount()
})

test('Workbench pelo prompt: ctrl+x 7 (settings:periodWeek) opens the Workbench', async ($, on) => {
  const w = testsWorld(on)
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  const band = await $.ui.mount({
    plugin: 'ec-studio',
    component: 'AbovePrompt',
    requestId: 'band',
    surface: 'terminal',
    props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 3, bodyColumns: 120, scroll: { offset: 0, bodyRows: 3 }, view: {} },
  } as never)

  const button = (await band.findAll({ type: 'Button' })).find(one => one.key === 'workbench-hidden')
  expect((button?.props as { action?: string }).action).toBe('settings:periodWeek')
  await band.press({ key: 'workbench-hidden' })
  expect(w.opened.some(one => (one as { id?: string }).id === 'ec-studio-wb')).toBe(true)
  await band.unmount()
})

test('Teclas na ajuda: the help lists t a x c n f e y and the common l r [ ] 6 with the words of the map', async ($, on) => {
  const w = testsWorld(on)
  const ui = await testsTabOf($, w)

  await ui.press({ key: 'key-help' })
  const text = await allText(ui)
  for (const words of [
    'roda todos os testes',
    'roda os testes do arquivo do cursor (Execução e Lentos)',
    'roda só os que falharam na última execução',
    'roda todos com cobertura',
    'Helix no arquivo do cursor',
    'envia ao agente a falha do cursor',
    'pede ao agente os testes que faltam (Specs), sem enviar',
    'aciona a linha do cursor',
    'Testes (Execução · Cobertura · Lentos · Specs)',
  ]) {
    expect(text).toContain(words)
  }
  expect(text).toMatch(/^1-6 +Arquivos · Diffs · Git · Specs · Projeto · Testes$/m)
  expect(text).toMatch(/^r +atualiza$/m)
  await ui.unmount()
})

test('Doca estreita: at 46 columns the tab row reads 1 Arq  2 Dif  3 Git  4 Spc  5 Prj  6 Tst; wide, Testes', async ($, on) => {
  const w = testsWorld(on)
  const tabTexts = async (ui: Mounted) => (await ui.findAll({ type: 'Button' })).filter(one => (one.key ?? '').startsWith('tab-')).map(one => one.text.trim())
  const narrow = await start($, w, false, 46)
  expect(await tabTexts(narrow)).toEqual(['1 Arq', '2 Dif', '3 Git', '4 Spc', '5 Prj', '6 Tst'])
  await narrow.unmount()

  const wide = await $.ui.mount(pane(false, 80))
  expect(await tabTexts(wide)).toEqual(['1 Arquivos', '2 Diffs', '3 Git', '4 Specs', '5 Projeto', '6 Testes'])
  await wide.unmount()
})

test('Sub-abas da aba Testes: the second row reads Execução  Cobertura  Lentos  Specs, the one on show marked; [ and ] go round', async ($, on) => {
  const w = testsWorld(on)
  const ui = await testsTabOf($, w)

  await ui.press({ key: 'tsub-coverage' })
  const row = (await ui.findAll({ type: 'Button' })).filter(one => (one.key ?? '').startsWith('tsub-'))
  expect(row.map(one => one.text.trim())).toEqual(['Execução', 'Cobertura', 'Lentos', 'Specs'])
  expect(row.find(one => one.key === 'tsub-coverage')?.text).toBe(' Cobertura ')
  await ui.press({ key: 'key-sub-next' })
  expect((await ui.findAll({ type: 'Button' })).find(one => one.key === 'tsub-slow')?.text).toBe(' Lentos ')
  await ui.press({ key: 'key-sub-prev' })
  await ui.press({ key: 'key-sub-prev' })
  await ui.press({ key: 'key-sub-prev' })
  expect((await ui.findAll({ type: 'Button' })).find(one => one.key === 'tsub-specs')?.text).toBe(' Specs ')
  await ui.unmount()
})

// ── Pure parts ──────────────────────────────────────────────────────────────

test('the numbers read as the tab writes them', () => {
  expect(pctText(72.6)).toBe('72,6%')
  expect(ppText(1.2)).toBe('+1,2 pp')
  expect(ppText(-0.8)).toBe('-0,8 pp')
  expect(durationText(850)).toBe('850 ms')
  expect(durationText(4200)).toBe('4,2 s')
  expect(durationText(125_000)).toBe('2 min 05 s')
  expect(rangesText([[13, 13], [20, 25]])).toBe('13, 20–25')
})
