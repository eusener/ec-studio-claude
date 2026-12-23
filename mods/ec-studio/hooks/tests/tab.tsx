// tests/tab.tsx: the Testes tab (change testing-tab): the header with the
// runner and what is running, then the sub-tab on show, each a list of cursor
// rows with their detail beneath (the dock) or on the right (the Workbench):
// Execução (the files of the latest run, failures first, and their tests),
// Cobertura, Lentos (and the unstable ones) and Specs (scenarios with a test).
// Drawing reads the `tests` atom and runs nothing.
import type { EngineInterface, RenderChildren } from 'claude-code'

import type { MissingScenario, TestCase, TestRun, TestsPanel, TestsState, View } from '../../types'
import { toPrompt } from '../agent.js'
import { openHelix } from '../helix.js'
import { ICON } from '../icons.js'
import type { PaneCtx } from '../pane/context.js'
import { filterOf } from '../pane/filter.js'
import { compactRoot } from '../project/tab.js'
import { patch } from '../repo.js'
import { TONE } from '../ui-kit.js'
import { newTestsAsk } from './ask.js'
import { NOT_A_FILE, NO_RUNNER, argvText, countsText, pressRun, shortOf } from './run.js'
import type { RunKind } from './run.js'
import { patchTests } from './state.js'

type Engine = EngineInterface

/** The detail under the cursor's row in the dock, at most (the Workbench has no limit). */
export const DETAIL_LINES = 8
/** What the tab says when a sub-tab needs a run of every test. */
export const NO_FULL_RUN = 'nenhuma execução completa ainda: t roda todos os testes'
const NO_TIMES = 'o runner não informa o tempo de cada teste'
export const NO_OPENSPEC = 'este projeto não usa OpenSpec'
/** What `n` says on a spec with nothing to create. */
export const NONE_MISSING = 'nenhum cenário sem teste'
/** A scenario whose name repeats across domains, with a test that names none of them. */
export const NO_DOMAIN = 'há teste com este nome, sem o domínio'

type Line = { text: string; color?: string }

// ── Words ──

/** `72,6`: one decimal, comma. */
const decimal = (value: number): string => value.toFixed(1).replace('.', ',')

/** `72,6%`. */
export const pctText = (value: number): string => `${decimal(value)}%`

/** `+1,2 pp` or `-0,8 pp`. */
export const ppText = (diff: number): string => `${diff < 0 ? '-' : '+'}${decimal(Math.abs(diff))} pp`

/** `850 ms`, `4,2 s` or `2 min 05 s`. */
export const durationText = (ms: number): string => {
  if (ms < 1000) {
    return `${Math.round(ms)} ms`
  }
  if (ms < 60_000) {
    return `${decimal(ms / 1000)} s`
  }
  const seconds = Math.round(ms / 1000)

  return `${Math.floor(seconds / 60)} min ${String(seconds % 60).padStart(2, '0')} s`
}

/** `13, 20–25`: the line ranges with no coverage. */
export const rangesText = (ranges: readonly (readonly [number, number])[]): string =>
  ranges.map(([from, to]) => (from === to ? String(from) : `${from}–${to}`)).join(', ')

/** The summary line of a run: `40 passaram · 2 falharam · 0 pulados · 1,3 s`. */
export const summaryOf = (run: TestRun): string => `${countsText(run.testes)} · ${durationText(run.duracao_ms)}`

const MARK: Readonly<Record<TestCase['estado'], readonly [string, string]>> = {
  passou: ['✓', TONE.ok],
  falhou: ['✕', TONE.bad],
  pulado: ['○', TONE.dim],
}

// ── Rows ──

/** The test files of a run, the ones with a failure first, then by name. */
export const filesOf = (run: TestRun): { arquivo: string; testes: TestCase[]; failed: number }[] => {
  const byFile = new Map<string, TestCase[]>()

  for (const test of run.testes) {
    byFile.set(test.arquivo, [...(byFile.get(test.arquivo) ?? []), test])
  }

  return [...byFile.entries()]
    .map(([arquivo, testes]) => ({ arquivo, testes, failed: testes.filter(one => one.estado === 'falhou').length }))
    .sort((one, other) => (one.failed > 0) !== (other.failed > 0) ? (one.failed > 0 ? -1 : 1) : one.arquivo.localeCompare(other.arquivo))
}

export const fileKey = (arquivo: string): string => `file:${arquivo}`
export const testKey = (arquivo: string, nome: string): string => `test:${arquivo}::${nome}`
export const specKey = (tipo: string, nome: string): string => `spec:${tipo}:${nome}`

type SpecLine = TestsPanel['specs']['linhas'][number]

/** A scenario's row: by names, not by position, so the cursor stays on it after a read. */
export const scenarioKey = (line: SpecLine, one: MissingScenario): string => `cen:${line.tipo}:${line.nome}|${one.dominio}|${one.cenario}`

/** The spec or change of a `spec:` or `cen:` row, and the scenarios with no test the row stands for. */
export const missingOf = (panel: TestsPanel, key: string): { line: SpecLine; missing: MissingScenario[] } | undefined => {
  for (const line of panel.specs.linhas) {
    if (specKey(line.tipo, line.nome) === key) {
      return { line, missing: line.faltam }
    }
    const one = key.startsWith('cen:') ? line.faltam.find(each => scenarioKey(line, each) === key) : undefined

    if (one !== undefined) {
      return { line, missing: [one] }
    }
  }

  return undefined
}

/** What a row key names: its kind and the rest (`test:a.php::nome` → ['test', 'a.php::nome']). */
const splitKey = (key: string): [string, string] => {
  const at = key.indexOf(':')

  return at === -1 ? ['', ''] : [key.slice(0, at), key.slice(at + 1)]
}

/** The test a `test:` key names, in the latest run. */
export const testOf = (panel: TestsPanel, key: string): TestCase | undefined => {
  const [kind, rest] = splitKey(key)

  return kind === 'test' ? panel.ultima?.testes.find(one => `${one.arquivo}::${one.nome}` === rest) : undefined
}

/** The file of the cursor's row, by sub-tab: the test file (Execução, Lentos), the code file (Cobertura), the spec.md (Specs). */
export const fileOfRow = (panel: TestsPanel, key: string): string => {
  const [kind, rest] = splitKey(key)

  if (kind === 'file' || kind === 'cov') {
    return rest
  }
  if (kind === 'test') {
    return testOf(panel, key)?.arquivo ?? ''
  }
  if (kind === 'slow') {
    return panel.lentos?.[Number(rest)]?.arquivo ?? ''
  }
  if (kind === 'flaky') {
    return panel.instaveis[Number(rest)]?.arquivo ?? ''
  }
  if (kind === 'spec') {
    return panel.specs.linhas.find(one => specKey(one.tipo, one.nome) === key)?.arquivo ?? ''
  }
  if (kind === 'cen') {
    return missingOf(panel, key)?.missing[0]?.arquivo ?? ''
  }

  return ''
}

/** The test file `a` runs from the cursor's row: only in Execução and Lentos. */
export const runTargetOf = (panel: TestsPanel, chosen: View): string =>
  chosen.testsSubtab === 'run' || chosen.testsSubtab === 'slow' ? fileOfRow(panel, chosen.cursor) : ''

type Row = { key: string; line: RenderChildren; press?: () => unknown; under?: Line[]; indent?: number }

const has = (needle: string, ...texts: string[]): boolean => needle === '' || texts.some(text => text.toLowerCase().includes(needle))

/** The rows of the sub-tab on show, the filter applied. */
function rowsOf($: Engine, ctx: PaneCtx, panel: TestsPanel, filter: string, hasDetail: boolean): Row[] {
  const { Text } = ctx.ui
  const { chosen } = ctx
  const needle = filter.trim().toLowerCase()
  const cursor = chosen.cursor
  const rows: Row[] = []

  if (chosen.testsSubtab === 'run') {
    const run = panel.ultima

    for (const file of run === null ? [] : filesOf(run)) {
      const fileMatches = has(needle, file.arquivo)
      const tests = file.testes.filter(test => fileMatches || has(needle, test.nome))

      if (tests.length === 0) {
        continue
      }
      const isOpen = chosen.testsFile === file.arquivo
      const passed = file.testes.filter(one => one.estado === 'passou').length

      rows.push({
        key: fileKey(file.arquivo),
        press: () => patch($, { testsFile: isOpen ? '' : file.arquivo }),
        line: (
          <Text>
            <Text color={TONE.dim}>{isOpen ? '▾ ' : '▸ '}</Text>
            {file.arquivo}
            {file.failed > 0 && <Text color={TONE.bad}>{` ✕${file.failed}`}</Text>}
            <Text color={TONE.ok}>{` ✓${passed}`}</Text>
          </Text>
        ),
      })
      if (!isOpen) {
        continue
      }
      for (const test of tests) {
        const key = testKey(test.arquivo, test.nome)
        const [mark, color] = MARK[test.estado]
        const first = test.mensagem.split('\n').find(line => line.trim() !== '') ?? ''

        rows.push({
          key,
          indent: 2,
          line: (
            <Text>
              <Text color={color}>{`${mark} `}</Text>
              {test.nome}
              {test.ms !== null && <Text color={TONE.dim}>{` · ${durationText(test.ms)}`}</Text>}
            </Text>
          ),
          under: hasDetail && cursor === key && test.estado === 'falhou' && first !== '' ? [{ text: first.trim(), color: TONE.bad }] : undefined,
        })
      }
    }
  } else if (chosen.testsSubtab === 'coverage') {
    for (const file of panel.cobertura?.arquivos ?? []) {
      if (!has(needle, file.arquivo)) {
        continue
      }
      const key = `cov:${file.arquivo}`
      const ranges = file.sem_cobertura ?? []

      rows.push({
        key,
        line: (
          <Text>
            <Text color={file.pct >= 80 ? TONE.ok : file.pct >= 50 ? TONE.warn : TONE.bad}>{pctText(file.pct).padStart(6)} </Text>
            {file.arquivo}
          </Text>
        ),
        under: hasDetail && cursor === key && ranges.length > 0 ? [{ text: `linhas sem cobertura: ${rangesText(ranges)}`, color: TONE.dim }] : undefined,
      })
    }
  } else if (chosen.testsSubtab === 'slow') {
    ;(panel.lentos ?? []).forEach((slow, at) => {
      if (has(needle, slow.arquivo, slow.nome)) {
        rows.push({
          key: `slow:${at}`,
          line: (
            <Text>
              <Text color={TONE.warn}>{durationText(slow.ms).padStart(9)} </Text>
              {slow.nome}
              <Text color={TONE.dim}>{` · ${slow.arquivo}`}</Text>
            </Text>
          ),
        })
      }
    })
    panel.instaveis.forEach((flaky, at) => {
      if (has(needle, flaky.arquivo, flaky.nome)) {
        rows.push({
          key: `flaky:${at}`,
          line: (
            <Text>
              <Text color={TONE.warn}>~ </Text>
              {flaky.nome}
              <Text color={TONE.dim}>{` · ${flaky.passou} passaram · ${flaky.falhou} falharam · ${flaky.arquivo}`}</Text>
            </Text>
          ),
        })
      }
    })
  } else {
    for (const one of panel.specs.linhas) {
      const scenarios = one.faltam.filter(each => has(needle, one.nome) || has(needle, each.cenario))

      if (!has(needle, one.nome) && scenarios.length === 0) {
        continue
      }
      const key = specKey(one.tipo, one.nome)
      const isOpen = chosen.testsSpec === key
      const isWhole = one.com_teste !== null && one.com_teste === one.total
      const count =
        one.com_teste === null
          ? `${one.total} ${one.total === 1 ? 'cenário' : 'cenários'}`
          : `${one.com_teste} de ${one.total} cenários com teste`

      rows.push({
        key,
        press: () => patch($, { testsSpec: isOpen ? '' : key }),
        line: (
          <Text>
            <Text color={TONE.dim}>{one.tipo === 'change' ? 'change ' : 'spec   '}</Text>
            {one.nome}
            <Text color={one.com_teste === null ? TONE.dim : isWhole ? TONE.ok : TONE.warn}>{` · ${count}`}</Text>
          </Text>
        ),
        under: hasDetail ? specLines(one, isOpen, cursor === key) : undefined,
      })
      if (!isOpen) {
        continue
      }
      const isMixed = new Set(one.faltam.map(each => each.dominio)).size > 1

      for (const each of scenarios) {
        rows.push({
          key: scenarioKey(one, each),
          indent: 2,
          line: (
            <Text>
              {each.cenario}
              {isMixed && <Text color={TONE.dim}>{` · ${each.dominio}`}</Text>}
              {each.sem_dominio && <Text color={TONE.warn}>{` · ${NO_DOMAIN}`}</Text>}
            </Text>
          ),
        })
      }
    }
  }

  return rows
}

/** Under a spec's row in the dock: the caption of its open list, and how many tests lack the domain. */
const specLines = (one: SpecLine, isOpen: boolean, isOnCursor: boolean): Line[] | undefined => {
  const homeless = one.faltam.filter(each => each.sem_dominio).length
  const lines = [
    ...(isOnCursor && homeless > 0 ? [{ text: `${homeless} com teste sem o domínio`, color: TONE.warn }] : []),
    ...(isOpen ? scenarioLines(one.sem_teste, one.com_teste === null).slice(0, 1) : []),
  ]

  return lines.length > 0 ? lines : undefined
}

/** The scenarios with no test, as lines. */
const scenarioLines = (names: readonly string[], isUncounted: boolean): Line[] =>
  names.length === 0
    ? [{ text: 'todos os cenários têm teste', color: TONE.ok }]
    : [
        { text: isUncounted ? 'cenários (sem execução completa para contar):' : 'sem teste:', color: TONE.dim },
        ...names.map(name => ({ text: `  ${name}`, color: TONE.fg })),
      ]

// ── The detail (the dock's under a row, the Workbench's right column) ──

/** What the row `key` holds, whole: a failure's message, a file's tests, a file's coverage, a spec's scenarios. */
export const detailLinesOf = (panel: TestsPanel, key: string): Line[] => {
  const [kind, rest] = splitKey(key)

  if (kind === 'test') {
    const test = testOf(panel, key)

    if (test === undefined) {
      return []
    }
    const [mark, color] = MARK[test.estado]
    const head: Line = { text: `${mark} ${test.nome} · ${test.arquivo}${test.ms === null ? '' : ` · ${durationText(test.ms)}`}`, color }

    return test.estado === 'falhou'
      ? [head, ...test.mensagem.split('\n').map(text => ({ text, color: TONE.fg }))]
      : [head]
  }
  if (kind === 'file') {
    return (panel.ultima?.testes ?? [])
      .filter(one => one.arquivo === rest)
      .map(one => ({ text: `${MARK[one.estado][0]} ${one.nome}`, color: MARK[one.estado][1] }))
  }
  if (kind === 'cov') {
    const file = panel.cobertura?.arquivos.find(one => one.arquivo === rest)

    if (file === undefined) {
      return []
    }
    const ranges = file.sem_cobertura

    return [
      { text: `${pctText(file.pct)} das linhas · ${file.arquivo}`, color: TONE.fg },
      ranges === null
        ? { text: 'o formato de cobertura deste runner não traz as linhas', color: TONE.dim }
        : ranges.length === 0
          ? { text: 'todas as linhas cobertas', color: TONE.ok }
          : { text: `linhas sem cobertura: ${rangesText(ranges)}`, color: TONE.warn },
    ]
  }
  if (kind === 'slow') {
    const slow = panel.lentos?.[Number(rest)]

    return slow === undefined ? [] : [{ text: `${durationText(slow.ms)} · ${slow.nome}`, color: TONE.warn }, { text: slow.arquivo, color: TONE.dim }]
  }
  if (kind === 'flaky') {
    const flaky = panel.instaveis[Number(rest)]

    return flaky === undefined
      ? []
      : [
          { text: flaky.nome, color: TONE.fg },
          { text: `${flaky.passou} passaram · ${flaky.falhou} falharam nas execuções completas mais recentes`, color: TONE.warn },
          { text: flaky.arquivo, color: TONE.dim },
        ]
  }
  if (kind === 'spec') {
    const one = panel.specs.linhas.find(line => specKey(line.tipo, line.nome) === key)

    return one === undefined ? [] : [{ text: one.arquivo, color: TONE.dim }, ...scenarioLines(one.sem_teste, one.com_teste === null)]
  }
  if (kind === 'cen') {
    const one = missingOf(panel, key)?.missing[0]

    return one === undefined
      ? []
      : [
          { text: one.cenario, color: TONE.fg },
          { text: `domínio: ${one.dominio}`, color: TONE.fg },
          ...(one.requisito === '' ? [] : [{ text: `requisito: ${one.requisito}`, color: TONE.fg }]),
          { text: one.arquivo, color: TONE.dim },
          ...(one.nome_pedido === '' ? [] : [{ text: `teste: ${one.nome_pedido}, ${one.lugar}`, color: TONE.dim }]),
          ...(one.repetido_em.length === 0 ? [] : [{ text: `o nome se repete em ${one.repetido_em.join(', ')}`, color: TONE.warn }]),
          ...(one.sem_dominio ? [{ text: NO_DOMAIN, color: TONE.warn }] : []),
        ]
  }

  return []
}

/** The Workbench's right column: the cursor's row, whole. */
export function testsDetailOf(ctx: PaneCtx, state: TestsState, key: string): RenderChildren {
  const { Box, Text } = ctx.ui
  const lines = state.panel === null ? [] : detailLinesOf(state.panel, key)

  if (lines.length === 0) {
    return ctx.empty('Mova o cursor para um item: ele abre aqui.')
  }

  return (
    <Box key={`tdetail:${key}`} flexDirection="column">
      {lines.map((line, at) => (
        <Text key={`tdl:${at}`} color={line.color ?? TONE.fg} wrap="wrap">
          {line.text === '' ? ' ' : line.text}
        </Text>
      ))}
    </Box>
  )
}

/** The ask the prompt gets for a failed test: its name, its file and the whole message. */
export const failureAsk = (test: TestCase): string =>
  `O teste "${test.nome}" de @${test.arquivo.replace(/^\/+/, '')} falhou com esta mensagem:\n\n${test.mensagem}\n\nAche a causa e corrija. `

// ── The tab ──

/**
 * The Testes tab, `ctx.width` columns wide. `hasDetail`: the detail of the
 * cursor's row under it (the dock); the Workbench draws it on the right.
 */
export function testsTab($: Engine, ctx: PaneCtx, state: TestsState, hasDetail: boolean): RenderChildren {
  const { Box, Text, Button } = ctx.ui
  const { act, sel, empty, chosen, tabKey, width } = ctx
  const panel = state.panel
  const runner = shortOf(panel)
  const running = state.running !== '' ? state.running : panel?.rodando ? `rodando ${runner}…` : ''
  const armed = chosen.armed.startsWith('tests-')

  const header = (
    <Box key="t-head" flexDirection="column">
      <Text color={TONE.brand} bold wrap="truncate-end">
        {ICON.check} Testes
        {panel !== null && panel.config !== null && <Text color={TONE.fg}>{` · ${runner}`}</Text>}
        {panel !== null && <Text color={TONE.dim}>{` · ${compactRoot(panel.raiz, ctx.info?.home)}`}</Text>}
        {state.isLoading ? <Text color={TONE.warn}> {ICON.spin}</Text> : ''}
      </Text>
      {panel !== null && panel.config !== null && Array.isArray(panel.config.comando) && (
        <Text key="t-cmd" color={TONE.dim} wrap="truncate-end">
          {argvText([...(panel.config.comando as string[]), ...((panel.config.args_resultado as string[] | undefined) ?? [])])}
        </Text>
      )}
      {running !== '' && (
        <Text key="t-running" color={TONE.warn} wrap="truncate-end">
          {ICON.spin} {running}
        </Text>
      )}
      {armed && state.confirm !== '' && (
        <Text key="t-confirm" color={TONE.warn} wrap="wrap">
          {ICON.warn} {state.confirm}
        </Text>
      )}
      {state.notice !== '' && (
        <Text key="t-notice" color={TONE.warn} wrap="wrap">
          {ICON.warn} {state.notice}
        </Text>
      )}
      {state.error !== '' && (
        <Text key="t-error" color={TONE.bad} wrap="wrap">
          {ICON.warn} {state.error}
        </Text>
      )}
    </Box>
  )

  if (panel === null) {
    return (
      <Box flexDirection="column">
        {header}
        {state.error === '' && empty('lendo qualidade/…')}
        {state.error !== '' && <Text color={TONE.dim}>r tentar de novo</Text>}
      </Box>
    )
  }

  // ── Keys ──
  const run = (kind: RunKind, target?: string) => async () => {
    await pressRun($, chosen, kind, target)
  }
  const label = (key: string, words: string) => (chosen.armed === `tests-${key}` ? `${key} de novo roda` : words)
  const target = runTargetOf(panel, chosen)

  const wanted = chosen.testsSubtab === 'specs' ? missingOf(panel, chosen.cursor) : undefined
  const createTests = async () => {
    if (wanted === undefined || wanted.missing.length === 0) {
      await patchTests($, { notice: NONE_MISSING, confirm: '' })

      return
    }
    await patchTests($, { notice: '', confirm: '' })
    await toPrompt($, newTestsAsk(wanted.missing, runner, wanted.line.com_teste !== null))
  }

  // First: the narrow legend cuts the last ones, and here this is the key to see.
  if (wanted !== undefined && panel.config_erro === null && panel.config !== null) {
    tabKey('new-tests', 'n', 'criar testes', createTests)
  }

  if (panel.config_erro === null && panel.config !== null) {
    tabKey('tests-all', 't', label('t', 'todos'), run('todos'))
    tabKey(
      'tests-file',
      'a',
      label('a', 'arquivo'),
      target === '' ? () => patchTests($, { notice: NOT_A_FILE, confirm: '' }) : run('arquivo', target),
    )
    tabKey('tests-failed', 'x', label('x', 'falhados'), run('falhados'))
    tabKey('tests-coverage', 'c', label('c', 'cobertura'), run('cobertura'))
  }

  if (panel.config_erro !== null) {
    return (
      <Box flexDirection="column">
        {header}
        <Text color={TONE.bad} wrap="wrap">
          {ICON.warn} {panel.config_erro}
        </Text>
        <Text color={TONE.dim} wrap="wrap">
          corrija o arquivo e tecle r
        </Text>
      </Box>
    )
  }
  if (panel.config === null) {
    return (
      <Box flexDirection="column">
        {header}
        {empty(NO_RUNNER)}
      </Box>
    )
  }

  const filter = filterOf($, ctx, typed => rowsOf($, ctx, panel, typed, false).map(row => row.key), 'filtrar a lista')
  const rows = rowsOf($, ctx, panel, chosen.filter, hasDetail)
  const cursorFile = fileOfRow(panel, chosen.cursor)

  tabKey('filter', 'f', 'filtro', filter.openFilter)
  if (cursorFile !== '') {
    tabKey('helix', 'e', 'helix', () => openHelix($, panel.raiz, cursorFile))
  }
  const failed = testOf(panel, chosen.cursor)

  if (failed !== undefined && failed.estado === 'falhou') {
    const send = () => toPrompt($, failureAsk(failed))

    tabKey('agent', 'y', 'agente', send)
    if (!ctx.silentKeys.some(one => one.id === 'agent-at')) {
      ctx.silentKeys.push({ id: 'agent-at', hotkey: '@', label: 'agente', press: send })
    }
  }

  const lines: RenderChildren[] = [header]
  const section = (text: string) => (
    <Box key={`ts-${text}`} marginTop={1} height={1} overflow="hidden">
      <Text color={TONE.dim} wrap="clip">{`── ${text} ${'─'.repeat(Math.max(0, width - text.length - 4))}`}</Text>
    </Box>
  )
  const detailBox = (key: string, under: Line[]) => {
    const shown = under.length <= DETAIL_LINES ? under : under.slice(0, DETAIL_LINES - 1)
    const more = under.length - shown.length

    return (
      <Box key={`tunder:${key}`} flexDirection="column" paddingLeft={4}>
        {shown.map((line, at) => (
          <Text key={`tu:${at}`} color={line.color ?? TONE.fg} wrap="truncate-end">
            {line.text}
          </Text>
        ))}
        {more > 0 && (
          <Text key="tu-more" color={TONE.dim}>
            … +{more} (no Workbench, tudo)
          </Text>
        )}
      </Box>
    )
  }
  const drawRow = (row: Row) => (
    <Box key={`trow:${row.key}`} flexDirection="column">
      <Button key={row.key} plain onPress={act(row.key, row.press ?? (() => undefined))}>
        {sel(row.key)}
        {row.indent !== undefined && <Text>{' '.repeat(row.indent)}</Text>}
        <Text wrap="truncate-end">{row.line as never}</Text>
      </Button>
      {row.key === chosen.cursor && wanted !== undefined && wanted.missing.length > 0 && (
        <Box key="t-new-tests" paddingLeft={4}>
          <Button key="act-new-tests" plain onPress={createTests}>
            <Text color={TONE.brand}>
              {row.key.startsWith('cen:') || wanted.missing.length === 1 ? 'criar o teste' : `criar ${wanted.missing.length} testes`}
            </Text>
          </Button>
        </Box>
      )}
      {row.under !== undefined && detailBox(row.key, row.under)}
    </Box>
  )

  if (filter.line !== undefined) {
    lines.push(<Box key="t-filter">{filter.line}</Box>)
  }

  if (chosen.testsSubtab === 'run') {
    const last = panel.ultima

    if (last === null) {
      lines.push(<Box key="t-none">{empty('nenhuma execução ainda', 't', 'roda todos os testes')}</Box>)
    } else {
      lines.push(
        <Text key="t-summary" wrap="truncate-end">
          <Text color={last.testes.some(one => one.estado === 'falhou') ? TONE.bad : TONE.ok} bold>
            {summaryOf(last)}
          </Text>
          <Text color={TONE.dim}>{` · ${last.tipo} · ${last.carimbo.slice(0, 16).replace('T', ' ')}`}</Text>
        </Text>,
      )
      if (last.tempo_esgotado) {
        lines.push(
          <Text key="t-overtime" color={TONE.warn}>
            {ICON.warn} a execução passou de 10 minutos
          </Text>,
        )
      }
      if (last.aviso !== null) {
        lines.push(
          <Text key="t-aviso" color={TONE.dim} wrap="wrap">
            {last.aviso}
          </Text>,
        )
      }
      if (last.sem_resultado) {
        lines.push(
          <Text key="t-broken" color={TONE.bad} wrap="wrap">
            {ICON.warn} {last.saida === 0 ? 'o comando não gravou o resultado' : `o comando saiu com ${last.saida} sem resultado`}
          </Text>,
        )
        last.saida_inicio
          .split('\n')
          .slice(0, hasDetail ? DETAIL_LINES : undefined)
          .forEach((text, at) => {
            lines.push(
              <Text key={`t-out:${at}`} color={TONE.dim} wrap="truncate-end">
                {text === '' ? ' ' : text}
              </Text>,
            )
          })
      }
      lines.push(...rows.map(drawRow))
    }
  } else if (chosen.testsSubtab === 'coverage') {
    const coverage = panel.cobertura

    if (coverage === null) {
      lines.push(<Box key="t-nocov">{empty('nenhuma execução com cobertura ainda', 'c', 'roda todos com cobertura')}</Box>)
    } else if (coverage.total === null) {
      lines.push(
        <Text key="t-covhint" color={TONE.warn} wrap="wrap">
          {ICON.warn} {coverage.dica ?? 'o comando não gravou a cobertura'}
        </Text>,
      )
      if (coverage.dica === null || coverage.dica === 'o comando não gravou a cobertura') {
        coverage.saida_inicio
          .split('\n')
          .slice(0, DETAIL_LINES)
          .forEach((text, at) => {
            lines.push(
              <Text key={`t-covout:${at}`} color={TONE.dim} wrap="truncate-end">
                {text === '' ? ' ' : text}
              </Text>,
            )
          })
      }
    } else {
      lines.push(
        <Text key="t-covtotal" wrap="truncate-end">
          <Text color={TONE.fg} bold>{`${pctText(coverage.total)} das linhas`}</Text>
          {coverage.diferenca_pp !== null ? (
            <Text color={coverage.diferenca_pp < 0 ? TONE.bad : TONE.ok}>{` · ${ppText(coverage.diferenca_pp)}`}</Text>
          ) : coverage.comparavel === false ? (
            <Text color={TONE.dim}> · sem comparação: o comando mudou</Text>
          ) : (
            ''
          )}
        </Text>,
      )
      lines.push(section('Arquivos, do menos coberto'))
      lines.push(...rows.map(drawRow))
    }
  } else if (chosen.testsSubtab === 'slow') {
    if (panel.lentos === null) {
      lines.push(<Box key="t-noslow">{empty(NO_FULL_RUN)}</Box>)
    } else {
      lines.push(section('Os mais lentos da última execução completa'))
      if (panel.lentos_sem_tempo) {
        lines.push(
          <Text key="t-notimes" color={TONE.dim}>
            {NO_TIMES}
          </Text>,
        )
      }
      lines.push(...rows.filter(row => row.key.startsWith('slow:')).map(drawRow))
    }
    lines.push(section(`Instáveis (${panel.instaveis.length})`))
    if (panel.instaveis.length === 0) {
      lines.push(
        <Text key="t-noflaky" color={TONE.dim}>
          nenhum teste trocou de resultado duas vezes nas 10 execuções completas mais recentes
        </Text>,
      )
    }
    lines.push(...rows.filter(row => row.key.startsWith('flaky:')).map(drawRow))
  } else {
    const specs = panel.specs

    if (!specs.existe) {
      lines.push(<Box key="t-nospec">{empty(NO_OPENSPEC)}</Box>)
    } else {
      if (!specs.completa) {
        lines.push(
          <Text key="t-nofull" color={TONE.warn}>
            nenhuma execução completa ainda
          </Text>,
        )
      }
      if (specs.linhas.length === 0) {
        lines.push(<Box key="t-nolines">{empty('nenhuma spec nem change com cenários')}</Box>)
      }
      lines.push(...rows.map(drawRow))
    }
  }

  return <Box flexDirection="column">{lines as never}</Box>
}
