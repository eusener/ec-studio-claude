// tests/state.ts: what the Testes tab shows (the `tests` atom), read from
// qualidade/ by the skill's script (`painel --json`), and the approval of the
// project's qualidade/config.json (design D10). One read at a time: a read asked
// during one joins it. Nothing here runs while drawing. The atom is written
// only here and by run.ts, through patchTests.
import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { TestsPanel, TestsState } from '../../types'
import { PANE, WB_PANE } from '../mode.js'
import { firstLine } from '../paths.js'
import { callPython, isTimeout, projectRoot } from '../project/manual.js'
import { readView } from '../repo.js'

type Engine = EngineInterface

/** How long one read of qualidade/ (`painel`, `detectar`, `rodar --so-argv`) may take. */
export const PANEL_MS = 30_000
/** While another session runs the suite (the lock on disk), the panel is read this often. */
export const POLL_MS = 5_000
/** The `$.store` key of the approved configs: the project's root → the SHA-256 of each config approved. */
export const APPROVED_KEY = 'ec-studio.tests.approved'
/** The approved hashes kept per project; the 21st drops the oldest. */
export const MAX_APPROVED = 20
/** What the tab says when python3 is missing. */
export const NO_PYTHON = 'a aba Testes precisa do python3: instale o python3 (3.9 ou mais novo) e tecle r'

export const EMPTY_TESTS: TestsState = { isRead: false, isLoading: false, panel: null, error: '', running: '', notice: '', confirm: '', at: 0 }

const tests = atom({ plugin: 'ec-studio', key: 'tests' } as const, EMPTY_TESTS, { shape: 'tests-2' })

export function readTests($: Engine): Promise<TestsState> {
  return read($, tests)
}

export async function patchTests($: Engine, change: Partial<TestsState>): Promise<void> {
  await update($, tests, (now): TestsState => ({ ...now, ...change }))
}

/** The skill's script, shipped with the plugin. */
function scriptOf($: Engine): string {
  return `${$.plugin.root}/skills/qualidade/scripts/qualidade.py`
}

/** One answer of qualidade.py: its JSON, out of time, or why there is none. */
export type Answer = { kind: 'ok'; data: Record<string, unknown> } | { kind: 'timeout' } | { kind: 'failed'; error: string }

/** One call to qualidade.py with `--raiz root`; a call cut by the engine's timeout is told apart. */
export async function callQualidade($: Engine, root: string, args: string[], timeoutMs: number): Promise<Answer> {
  const called = await callPython($, scriptOf($), root, args, timeoutMs)

  if (called.kind === 'timeout') {
    return { kind: 'timeout' }
  }
  if (called.kind === 'no-python') {
    return { kind: 'failed', error: NO_PYTHON }
  }
  if (called.kind === 'error') {
    return { kind: 'failed', error: called.error }
  }
  const { exitCode, stdout, stderr } = called.ran

  if (exitCode !== 0) {
    if (exitCode === -1 && isTimeout(`${stderr} ${stdout}`)) {
      return { kind: 'timeout' }
    }

    return { kind: 'failed', error: firstLine(stderr || stdout) || `qualidade.py saiu com ${exitCode}` }
  }
  try {
    const data = JSON.parse(stdout) as unknown

    if (typeof data !== 'object' || data === null || Array.isArray(data)) {
      return { kind: 'failed', error: 'qualidade.py: resposta inesperada' }
    }

    return { kind: 'ok', data: data as Record<string, unknown> }
  } catch {
    return { kind: 'failed', error: 'qualidade.py: resposta inesperada' }
  }
}

// ── Approval (D10) ──

type Approved = Record<string, string[]>

async function approvedOf($: Engine): Promise<Approved> {
  const stored = (await $.store.get(APPROVED_KEY).catch(() => undefined)) as unknown

  return typeof stored === 'object' && stored !== null && !Array.isArray(stored) ? (stored as Approved) : {}
}

/** Whether this computer approved the config with this hash for the project at `root`. */
export async function isApproved($: Engine, root: string, hash: string): Promise<boolean> {
  return hash !== '' && (await approvedOf($))[root]?.includes(hash) === true
}

/** Approves a config's hash for the project; the newest 20 stay. */
export async function approve($: Engine, root: string, hash: string): Promise<void> {
  if (hash === '') {
    return
  }
  const all = await approvedOf($)
  const kept = [...(all[root] ?? []).filter(one => one !== hash), hash].slice(-MAX_APPROVED)

  await $.store.set(APPROVED_KEY, { ...all, [root]: kept })
}

// ── Reading ──

// A run this session started and still waits for: the polling leaves it to that run.
let isRunningHere = false
let poll: { cancel: () => void } | undefined

export const runningHere = (): boolean => isRunningHere

export const setRunningHere = (running: boolean): void => {
  isRunningHere = running
}

const isPanel = (data: Record<string, unknown>): boolean => typeof data.raiz === 'string' && Array.isArray(data.instaveis)

async function readNow($: Engine): Promise<void> {
  await patchTests($, { isLoading: true })
  try {
    const root = await projectRoot($)
    let answer = await callQualidade($, root, ['painel', '--json'], PANEL_MS)

    // No config yet and a runner found: the panel writes it, and approves what it wrote.
    if (answer.kind === 'ok' && isPanel(answer.data)) {
      const panel = answer.data as unknown as TestsPanel

      if (panel.config === null && panel.config_erro === null && panel.detectado !== null) {
        const found = await callQualidade($, root, ['detectar', '--gravar'], PANEL_MS)

        if (found.kind === 'ok' && found.data.gravado === true && typeof found.data.hash === 'string') {
          await approve($, root, found.data.hash)
        }
        answer = await callQualidade($, root, ['painel', '--json'], PANEL_MS)
      }
    }
    const at = await $.clock.now()

    if (answer.kind === 'timeout') {
      await patchTests($, { isRead: true, isLoading: false, error: 'a leitura de qualidade/ não terminou em 30 s · r tenta de novo', at })

      return
    }
    if (answer.kind === 'failed') {
      await patchTests($, { isRead: true, isLoading: false, error: answer.error, at })

      return
    }
    if (!isPanel(answer.data)) {
      const why = typeof answer.data.erro === 'string' ? answer.data.erro : 'qualidade.py painel: resposta inesperada'
      await patchTests($, { isRead: true, isLoading: false, error: why, at })

      return
    }
    const panel = answer.data as unknown as TestsPanel

    await patchTests($, { isRead: true, isLoading: false, panel, error: '', at })
    if (panel.rodando !== null && !isRunningHere && poll === undefined) {
      poll = $.clock.after(POLL_MS, () => {
        poll = undefined
        void tickTests($)
      })
    }
  } catch (error) {
    await patchTests($, { isRead: true, isLoading: false, error: firstLine(String(error)) })
  }
}

let tail: Promise<void> = Promise.resolve()
let queuedRead: Promise<void> | undefined

/** Reads qualidade/ again: after the read under way, if any; asks meanwhile join this one. */
export function refreshTests($: Engine): Promise<void> {
  if (queuedRead !== undefined) {
    return queuedRead
  }
  const queued = tail
    .then(async () => {
      queuedRead = undefined
      await readNow($)
    })
    .catch(() => undefined)
  tail = queued
  queuedRead = queued

  return queued
}

/** Whether the Testes tab is on show now, in the dock or the Workbench. */
export async function isTestsShown($: Engine): Promise<boolean> {
  if ((await readView($)).tab !== 'tests') {
    return false
  }
  const panes = await $.ui.panes().catch(() => [])

  return panes.some(pane => (pane.id === PANE || pane.id === WB_PANE) && pane.isPlaced !== false)
}

/** At a turn's end, at a session's start and while another session runs: reads only while the tab shows. */
export async function tickTests($: Engine): Promise<void> {
  if (await isTestsShown($)) {
    await refreshTests($)
  }
}

/** A new session (or a reload): no run of this instance is waited for; the lock on disk tells the rest. */
export async function startTests($: Engine): Promise<void> {
  isRunningHere = false
  poll?.cancel()
  poll = undefined
  await patchTests($, { running: '', notice: '', confirm: '' })
}
