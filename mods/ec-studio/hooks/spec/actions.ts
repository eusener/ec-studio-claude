// spec/actions.ts: what the Specs tab asks of Claude (the OpenSpec skills,
// sent as the person's own prompt), what it runs itself (openspec validate)
// and the bridge from a change to its git branch (`feat/<change>`).
import type { EngineInterface } from 'claude-code'

import type { SpecChange, SpecProject } from '../../types'
import { createBranch, gitIn, run, switchBranch } from '../git.js'
import { ICON } from '../icons.js'
import { firstLine } from '../paths.js'
import { busy, fail } from '../repo.js'
import { parseJson, stripDate } from './parse.js'

type Engine = EngineInterface

export type DepState = 'archived' | 'pending' | 'done' | 'missing'

/** Where a change named in `depends_on` stands. */
export const depState = (name: string, state: SpecProject): DepState => {
  const active = state.changes.find(change => change.name === name)

  if (active !== undefined) {
    return active.totalTasks > 0 && active.completedTasks === active.totalTasks ? 'done' : 'pending'
  }

  return state.archived.some(one => one.folder === name || one.name === name || stripDate(one.folder) === name) ? 'archived' : 'missing'
}

/** The changes it waits for that are not done yet. */
export const blockersOf = (change: SpecChange, state: SpecProject): string[] =>
  change.dependsOn.filter(dep => {
    const told = depState(dep, state)

    return told === 'pending' || told === 'missing'
  })

/** The branch a change is worked on. */
export const branchOfChange = (name: string): string => `feat/${name}`

// The texts sent to Claude: each names the skill and the change.
export const applyAsk = (name: string): string => `Use a skill openspec-apply-change para implementar a change "${name}".`
/** `applyAsk` for the session opened in the change's worktree: it stops for review. */
export const applyInTreeAsk = (name: string): string =>
  `${applyAsk(name)} Você está na worktree desta change. Ao concluir as tarefas, pare para revisão: não faça commit, push, PR nem merge.`
export const reviewAsk = (name: string): string =>
  `Use a skill ec-studio:review para fazer a revisão elephant-goldfish da change "${name}".`
export const archiveAsk = (name: string): string => `Use a skill openspec-archive-change para arquivar a change "${name}".`
export const reconcileAsk = (name: string, files: readonly string[]): string =>
  `Use a skill openspec-update-change na change "${name}": editei à mão ${files.join(', ')}. Reconcilie os outros artefatos e o INTENT.md com essa edição.`
export const proposeAsk = (text: string): string => `Use a skill openspec-propose para propor uma nova change: ${text}`

/** Hands the prompt to the session as if the person typed it. */
export async function askClaude($: Engine, text: string, told: string): Promise<void> {
  try {
    await $.prompt.submit({ text, asUser: true })
    $.ui.toast(`${ICON.bolt} ${told}`)
  } catch (error) {
    $.ui.toast(`${ICON.warn} ${String(error)}`)
  }
}

type Validated = { items?: { valid?: boolean; issues?: { level?: string; message?: string }[] }[] }

/** `openspec validate <change>`, told in a toast: valid, or the first problem. */
export async function validateChange($: Engine, root: string, name: string): Promise<void> {
  await busy($, `validando ${name}…`, async () => {
    const ran = await run($, ['openspec', 'validate', name, '--json'], root, 30000)
    const item = (parseJson(ran.stdout) as Validated | undefined)?.items?.[0]
    const problems = (item?.issues ?? []).filter(issue => issue.level !== 'INFO')

    $.ui.toast(
      item === undefined
        ? `${ICON.warn} validate: ${firstLine(ran.stderr || ran.stdout) || `saiu com ${ran.exitCode}`}`
        : item.valid === true && problems.length === 0
          ? `${ICON.valid} ${name} válida`
          : `${ICON.warn} ${name}: ${problems.length} problema(s) — ${firstLine(problems[0]?.message ?? '')}`,
    )
  })
}

/**
 * `b`: to the change's branch, made from the current one when missing. A
 * switch git refuses (local changes it would overwrite) is told by git's
 * first line, and the session stays where it was.
 */
export async function toChangeBranch($: Engine, repoRoot: string, current: string, branches: readonly string[], name: string): Promise<void> {
  const branch = branchOfChange(name)

  if (current === branch) {
    $.ui.toast(`${ICON.branch} já está no branch ${branch}`)

    return
  }
  await busy($, `trocando para ${branch}…`, async () => {
    const git = gitIn($, repoRoot)

    if (branches.includes(branch)) {
      if (!fail($, 'git switch', await switchBranch(git, branch))) {
        $.ui.toast(`${ICON.branch} no branch ${branch}`)
      }

      return
    }
    const created = await createBranch(git, branch)

    if (created.kind === 'done') {
      $.ui.toast(`${ICON.branch} branch ${branch} criado a partir de ${current || 'HEAD'}`)
    } else if (created.kind === 'exists') {
      if (!fail($, 'git switch', await switchBranch(git, branch))) {
        $.ui.toast(`${ICON.branch} no branch ${branch}`)
      }
    } else if (created.kind === 'invalid') {
      $.ui.toast(`${ICON.warn} ${branch} não é um nome de branch válido`)
    } else {
      fail($, 'git switch', created.ran)
    }
  })
}
