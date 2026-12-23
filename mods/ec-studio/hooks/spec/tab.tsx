// spec/tab.tsx: the Specs tab (OpenSpec, ported from ec-spec). Its sub-tabs
// are Changes, Detalhe, Docs, Deps and Issues, switched by [ / ] or a click on
// the row the chrome draws. This file holds what they share: the changes in
// order, the selected one, the actions on it and the keys that start them.
import type { EngineInterface, RenderChildren } from 'claude-code'

import type { Activity, Doc, IssuesState, SpecChange, SpecProject } from '../../types'
import { confirmed } from '../confirm.js'
import { ICON } from '../icons.js'
import type { DraftScope } from '../issues/draft.js'
import { issuesTab } from '../issues/pane.js'
import type { ManualData } from '../issues/problems.js'
import { focusField } from '../mode.js'
import type { PaneCtx } from '../pane/context.js'
import { isEditLocked } from '../pane/context.js'
import { filterOf } from '../pane/filter.js'
import type { Filter } from '../pane/filter.js'
import { patch } from '../repo.js'
import { TONE } from '../ui-kit.js'
import {
  applyAsk,
  archiveAsk,
  askClaude,
  blockersOf,
  proposeAsk,
  reconcileAsk,
  reviewAsk,
  toChangeBranch,
  validateChange,
} from './actions.js'
import { changesOf } from './changes.js'
import { depsOf } from './deps.js'
import { detailOf } from './detail.js'
import { docsOf } from './docs.js'
import { isRunning, loadDoc } from './state.js'
import { applyInTree, lookTree } from './worktree.js'

type Engine = EngineInterface

/** What the render hook read for the tab: OpenSpec, the open file and the session's work. */
export type SpecData = {
  spec: SpecProject
  doc: Doc
  now: Activity
  /** What gh said of the issues at the last read. */
  issues: IssuesState
  /** The manual's problems for the Issues sub-tab (change manual-problems-to-issues). */
  manual?: ManualData
  /** The clock when drawing (`$.clock.now()`). */
  at: number
  /** The rows the pane's window has, for the edit field. */
  paneRows: number
}

/** What the sub-tabs share while one draws. */
export type SpecView = SpecData & {
  /** Running first, then the most recently touched. */
  changes: SpecChange[]
  /** `changes` through the filter (Changes only). */
  visible: SpecChange[]
  /** The change the actions act on: the cursor's in Changes, else the chosen one. */
  current: SpecChange | undefined
  /** Files edited from the pane for `current`, not reconciled yet. */
  pending: string[]
  filter: Filter
  isArmed: (what: 'apply' | 'apply-tree' | 'archive') => boolean
  apply: () => Promise<void>
  /** Implements it in a worktree of its own, by another session (change run-change-in-worktree). */
  applyTree: () => Promise<void>
  review: () => Promise<void>
  archive: () => Promise<void>
  validate: () => Promise<void>
  reconcile: () => Promise<void>
  toBranch: () => Promise<void>
  newChange: () => Promise<void>
  propose: (typed: string) => Promise<void>
  /** Opens a planning file of `current` in Docs ('' for the list). */
  openFile: (file: string) => Promise<void>
  /** A Detail artifact row: its one file, or the Docs list when it has several (specs). */
  openArtifact: (id: string) => Promise<void>
  /** Chooses a change and shows its Detail. */
  choose: (name: string) => Promise<void>
}

const ARTIFACT_FILES: Readonly<Record<string, string>> = {
  intent: 'INTENT.md',
  proposal: 'proposal.md',
  design: 'design.md',
  tasks: 'tasks.md',
  review: 'REVIEW.md',
}

/** The files an artifact row of Detail stands for. */
export const filesOf = (change: SpecChange, id: string): string[] =>
  change.files.filter(file => (id === 'specs' ? file.startsWith('specs/') : file === ARTIFACT_FILES[id]))

const TASK_BAR = 10

export const bar = (done: number, total: number): string => {
  const filled = total === 0 ? 0 : Math.round((done / total) * TASK_BAR)

  return `${'▰'.repeat(filled)}${'▱'.repeat(TASK_BAR - filled)}`
}

export const artifactColor = (status: string): string =>
  status === 'done' ? TONE.ok : status === 'ready' ? TONE.warn : status === 'skipped' ? TONE.dim : TONE.bad

export const artifactMark = (status: string): string =>
  status === 'done' ? ICON.check : status === 'ready' ? ICON.open : status === 'skipped' ? '–' : ICON.lock

function specViewOf($: Engine, ctx: PaneCtx, data: SpecData): SpecView {
  const { chosen } = ctx
  const { spec, now, at } = data
  const running = (name: string) => isRunning(name, now, at)
  const changes = [...spec.changes].sort((a, b) =>
    running(a.name) !== running(b.name) ? (running(a.name) ? -1 : 1) : b.lastModified.localeCompare(a.lastModified),
  )
  const needle = chosen.subtab === 'changes' ? chosen.filter.trim().toLowerCase() : ''
  const visible = needle === '' ? changes : changes.filter(change => change.name.toLowerCase().includes(needle))
  const underCursor = chosen.subtab === 'changes' && chosen.cursor.startsWith('change:') ? chosen.cursor.slice('change:'.length) : ''
  const named = (name: string) => (name === '' ? undefined : visible.find(change => change.name === name))
  // A selection the filter hides gives way to the first change left.
  const current = named(underCursor) ?? named(chosen.specSelected) ?? visible[0]
  const pending = current === undefined ? [] : (chosen.reconcile[current.name] ?? [])
  const filter = filterOf(
    $,
    ctx,
    typed => {
      const lower = typed.trim().toLowerCase()

      return changes.filter(change => lower === '' || change.name.toLowerCase().includes(lower)).map(change => `change:${change.name}`)
    },
    'filtrar changes pelo nome',
  )
  const isArmed = (what: 'apply' | 'apply-tree' | 'archive') => current !== undefined && chosen.armed === `${what}:${current.name}`

  const apply = async () => {
    if (current === undefined) {
      return
    }
    const blockers = blockersOf(current, spec)

    if (blockers.length > 0 && !(await confirmed($, chosen, `apply:${current.name}`))) {
      $.ui.toast(`${ICON.lock} depende de ${blockers.join(', ')}: x de novo executa mesmo assim`)

      return
    }
    await patch($, { armed: '' })
    await askClaude($, applyAsk(current.name), `executando ${current.name}`)
  }
  const applyTree = async () => {
    if (current === undefined) {
      return
    }
    const ask = { change: current, root: ctx.state.root, isRepo: ctx.state.isRepo, specRoot: spec.root }
    const found = await lookTree($, ask)

    if (found === undefined) {
      return
    }
    const blockers = blockersOf(current, spec)
    const reasons = [
      found.tree === undefined ? '' : 'a worktree já existe, talvez com uma sessão aberta',
      found.artifacts,
      blockers.length > 0 ? `depende de ${blockers.join(', ')}` : '',
    ].filter(Boolean)

    if (reasons.length > 0 && !(await confirmed($, chosen, `apply-tree:${current.name}`))) {
      $.ui.toast(`${ICON.warn} ${reasons.join('; ')}: w de novo executa`)

      return
    }
    await patch($, { armed: '' })
    await applyInTree($, ask, found)
  }
  const review = async () => {
    if (current !== undefined) {
      await askClaude($, reviewAsk(current.name), `revisão de ${current.name} pedida`)
    }
  }
  const archive = async () => {
    if (current === undefined || !(await confirmed($, chosen, `archive:${current.name}`))) {
      return
    }
    await askClaude($, archiveAsk(current.name), `arquivando ${current.name}`)
  }
  const validate = async () => {
    if (current !== undefined) {
      await validateChange($, spec.root, current.name)
    }
  }
  const reconcile = async () => {
    if (current === undefined || pending.length === 0) {
      return
    }
    const name = current.name
    await patch($, { reconcile: Object.fromEntries(Object.entries(chosen.reconcile).filter(([one]) => one !== name)) })
    await askClaude($, reconcileAsk(name, pending), `reconciliação de ${name} pedida`)
  }
  const toBranch = async () => {
    if (current === undefined) {
      return
    }
    if (!ctx.state.isRepo) {
      $.ui.toast(`${ICON.warn} esta pasta não é um repositório git`)

      return
    }
    await toChangeBranch($, ctx.state.root, ctx.state.branch, ctx.state.branches, current.name)
  }
  const newChange = async () => {
    if (!isEditLocked($, chosen)) {
      await focusField($, 'new-change')
    }
  }
  const propose = async (typed: string) => {
    const text = typed.trim()

    if (text === '') {
      return
    }
    await ctx.backToCode('new-focus')
    await askClaude($, proposeAsk(text), 'proposta enviada')
  }
  const openFile = async (file: string) => {
    if (current === undefined || isEditLocked($, chosen)) {
      return
    }
    if (file !== '' && !(await loadDoc($, current, file))) {
      await patch($, { subtab: 'docs', specSelected: current.name, specFile: '' })

      return
    }
    await patch($, { subtab: 'docs', specSelected: current.name, specFile: file, armed: '', cursor: '' })
  }
  const openArtifact = async (id: string) => {
    if (current !== undefined) {
      const files = filesOf(current, id)
      await openFile(files.length === 1 ? (files[0] ?? '') : '')
    }
  }
  const choose = async (name: string) => {
    if (isEditLocked($, chosen)) {
      return
    }
    await patch($, {
      specSelected: name,
      subtab: 'detail',
      armed: '',
      cursor: '',
      filter: '',
      isFiltering: false,
      specFile: name === chosen.specSelected ? chosen.specFile : '',
    })
  }

  return {
    ...data,
    changes,
    visible,
    current,
    pending,
    filter,
    isArmed,
    apply,
    applyTree,
    review,
    archive,
    validate,
    reconcile,
    toBranch,
    newChange,
    propose,
    openFile,
    openArtifact,
    choose,
  }
}

/** The keys of the actions on a change (Changes and Detalhe): x w v y b, and n. */
export function changeKeys(ctx: PaneCtx, view: SpecView): void {
  const { tabKey } = ctx

  if (view.current !== undefined) {
    tabKey('apply', 'x', view.isArmed('apply') ? 'executar? x de novo' : 'executar', view.apply)
    tabKey('apply-tree', 'w', view.isArmed('apply-tree') ? 'executar em worktree? w de novo' : 'executar em worktree', view.applyTree)
    tabKey('review', 'v', 'revisar', view.review)
    tabKey('validate', 'y', 'validar', view.validate)
    tabKey('branch', 'b', 'branch', view.toBranch)
  }
  tabKey('create', 'n', 'nova change', view.newChange)
}

/** What a new issue from the selected change needs (Changes and Detalhe). */
export const draftScopeOf = (view: SpecView): DraftScope => ({ issues: view.issues, spec: view.spec, change: view.current })

/** `s` while the selected change has files edited from the pane. */
export function reconcileKey(ctx: PaneCtx, view: SpecView): void {
  if (view.current !== undefined && view.pending.length > 0) {
    ctx.tabKey('reconcile', 's', `reconciliar (${view.pending.length})`, view.reconcile)
  }
}

/** The action row under a change: executar, executar em worktree, revisar, validar, arquivar. */
export function actionsOf(ctx: PaneCtx, view: SpecView): RenderChildren {
  const { Box, Button, Text } = ctx.ui
  const isApply = view.isArmed('apply')
  const isApplyTree = view.isArmed('apply-tree')
  const isArchive = view.isArmed('archive')

  return (
    <Box flexDirection="row" columnGap={2} flexWrap="wrap" marginTop={1}>
      <Button key="act-apply" plain onPress={view.apply}>
        <Text color={TONE.onBrand} backgroundColor={isApply ? TONE.warn : TONE.ok} bold>
          {` ${ICON.play} ${isApply ? 'executar? x de novo' : 'executar'} `}
        </Text>
      </Button>
      <Button key="act-apply-tree" plain onPress={view.applyTree}>
        <Text color={isApplyTree ? TONE.warn : TONE.ok} bold>
          {ICON.trees} {isApplyTree ? 'executar em worktree? w de novo' : 'executar em worktree'}
        </Text>
      </Button>
      <Button key="act-review" plain onPress={view.review}>
        <Text color={TONE.note} bold>
          {ICON.review} revisar
        </Text>
      </Button>
      <Button key="act-validate" plain onPress={view.validate}>
        <Text color={TONE.fg}>{ICON.valid} validar</Text>
      </Button>
      <Button key="act-archive" plain onPress={view.archive}>
        <Text color={isArchive ? TONE.warn : TONE.dim} bold={isArchive}>
          {ICON.archive} {isArchive ? 'arquivar? z de novo' : 'arquivar'}
        </Text>
      </Button>
    </Box>
  )
}

/** "reconciliar (N)", while the selected change has files edited from the pane. */
export function reconcileButtonOf(ctx: PaneCtx, view: SpecView): RenderChildren {
  const { Button, Text } = ctx.ui

  return view.pending.length > 0 ? (
    <Button key="act-reconcile" plain onPress={view.reconcile}>
      <Text color={TONE.note} bold>
        {ICON.sync} reconciliar ({view.pending.length})
      </Text>
    </Button>
  ) : undefined
}

/** What failed (the CLI missing, `openspec list` failing, no OpenSpec here) and what to do. */
function notProjectOf(ctx: PaneCtx, spec: SpecProject): RenderChildren {
  const { Box, Text } = ctx.ui

  return (
    <Box key="not-project" flexDirection="column">
      {spec.errorKind === 'missing' ? (
        <Box flexDirection="column">
          <Text color={TONE.bad} bold>
            {ICON.warn} CLI `openspec` não encontrado
          </Text>
          <Text color={TONE.dim} wrap="wrap">
            instale com `npm i -g @fission-ai/openspec` ou confira o PATH
          </Text>
        </Box>
      ) : spec.errorKind === 'failed' ? (
        <Box flexDirection="column">
          <Text color={TONE.bad} bold>
            {ICON.warn} `openspec list` falhou
          </Text>
          <Text color={TONE.fg} wrap="wrap">
            {spec.error}
          </Text>
          <Text color={TONE.dim} wrap="wrap">
            rode `openspec doctor` para ver o que há, e tecle r para tentar de novo
          </Text>
        </Box>
      ) : (
        <Box flexDirection="column">
          <Text color={TONE.fg}>esta pasta não usa OpenSpec</Text>
          <Text color={TONE.dim} wrap="wrap">
            rode `openspec init` para começar; a sub-aba Issues continua disponível
          </Text>
        </Box>
      )}
    </Box>
  )
}

export function specTab($: Engine, ctx: PaneCtx, data: SpecData): RenderChildren {
  const { chosen } = ctx

  if (chosen.subtab === 'issues') {
    return issuesTab($, ctx, { issues: data.issues, spec: data.spec, manual: data.manual })
  }
  if (!data.spec.isProject) {
    return notProjectOf(ctx, data.spec)
  }
  const view = specViewOf($, ctx, data)

  return chosen.subtab === 'detail'
    ? detailOf($, ctx, view)
    : chosen.subtab === 'docs'
      ? docsOf($, ctx, view)
      : chosen.subtab === 'deps'
        ? depsOf(ctx, view)
        : changesOf($, ctx, view)
}
