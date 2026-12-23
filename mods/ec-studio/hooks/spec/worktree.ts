// spec/worktree.ts: implements a change in a worktree of its own, by another
// Claude Code session (`w` in Changes and Detalhe, change
// run-change-in-worktree). It finds or makes the worktree of `feat/<change>`,
// takes the change's folder there as it is on disk, and opens the session in
// a herdr pane or in a terminal window. The current session is left alone.
import type { EngineInterface } from 'claude-code'

import type { SpecChange } from '../../types'
import { addWorktree, git, gitIn, parseWorktrees, run } from '../git.js'
import type { Ran } from '../git.js'
import { ICON } from '../icons.js'
import { dirname, firstLine, join, shellQuote } from '../paths.js'
import { busy } from '../repo.js'
import { applyInTreeAsk, branchOfChange } from './actions.js'

type Engine = EngineInterface

/** The change to run, and where the session and its OpenSpec are. */
export type TreeAsk = {
  change: Pick<SpecChange, 'name' | 'root'>
  /** The session's repository root, as git tells it. */
  root: string
  isRepo: boolean
  /** The OpenSpec root (`openspec list`), at `root`, under it, or outside (a store). */
  specRoot: string
}

/** What was found before anything is made. */
export type Look = {
  main: string
  /** The change's worktree, when git already has one. */
  tree: string | undefined
  /** The change's folder inside the repository; undefined when it lives outside (a store). */
  prefix: string | undefined
  /** Its real path on disk, to copy from. */
  source: string
  /** The marker that a copy began and did not end (D2). */
  marker: string
  /** Where the marker and the folders set aside live, inside the common git dir. */
  keep: string
  /** For a worktree that exists: what the warning says of its artifacts, '' for nothing. */
  artifacts: string
}

/** A reason to stop, told to the person as it is. */
class Stop extends Error {}

const CHANGE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/
const COPY_MS = 60000
const PROBE_MS = 15000

const why = (ran: Ran): string => firstLine(ran.stderr || ran.stdout) || `saiu com ${ran.exitCode}`

/** git's own reason: `worktree add` says what it prepares before what went wrong. */
const gitWhy = (ran: Ran): string => /^(?:fatal|error): .*$/m.exec(ran.stderr)?.[0] ?? why(ran)

const must = (what: string, ran: Ran): Ran => {
  if (ran.exitCode !== 0) {
    throw new Stop(`${what}: ${why(ran)}`)
  }

  return ran
}

/** `folder` relative to the repository at `root` ('' for the root); undefined when it is not in it. */
async function insideOf($: Engine, root: string, folder: string): Promise<string | undefined> {
  const ran = await git($, folder, ['rev-parse', '--show-toplevel', '--show-prefix'])
  const [top, prefix] = ran.stdout.split('\n')

  return ran.exitCode === 0 && top === root ? (prefix ?? '').replace(/\/$/, '') : undefined
}

/** `diff -rq`: 0 is the same, 1 differs, anything else could not compare. */
async function compare($: Engine, source: string, target: string): Promise<'same' | 'differs' | 'unknown'> {
  const { exitCode } = await run($, ['diff', '-rq', source, target], undefined, COPY_MS)

  return exitCode === 0 ? 'same' : exitCode === 1 ? 'differs' : 'unknown'
}

async function look($: Engine, on: TreeAsk): Promise<Look> {
  const { name } = on.change
  const branch = branchOfChange(name)

  if (!on.isRepo) {
    throw new Stop('esta pasta não é um repositório git')
  }
  if (!CHANGE_NAME.test(name)) {
    throw new Stop(`"${name}" não serve de nome de branch e de pasta`)
  }
  // Asked now: what the pane shows may be old.
  const trees = parseWorktrees(must('git worktree list', await git($, on.root, ['worktree', 'list', '--porcelain'])).stdout, on.root)
  const main = trees.find(tree => tree.isMain)?.path ?? on.root
  const found = trees.find(tree => tree.branch === branch)

  if (found !== undefined && (found.isMain || found.isCurrent)) {
    throw new Stop(`${branch} está aberto ${found.isCurrent ? 'na pasta desta sessão' : 'na worktree principal'} (${found.path})`)
  }
  if (found !== undefined && !(await $.fs.exists(found.path))) {
    throw new Stop(`a pasta da worktree ${found.path} não existe mais: rode git worktree prune`)
  }
  if (!(await $.fs.exists(on.change.root))) {
    throw new Stop(`a pasta da change não existe mais: ${on.change.root}`)
  }
  const prefix = await insideOf($, on.root, on.change.root)

  if (prefix !== undefined && prefix.split('/').pop() !== name) {
    throw new Stop(`a pasta da change não tem o nome dela: ${prefix || on.root}`)
  }
  const common = must('git', await git($, on.root, ['rev-parse', '--git-common-dir'])).stdout.trim()
  const keep = join(common.startsWith('/') ? common : join(on.root, common), 'ec-studio')
  const marker = join(keep, `preparo-${name}`)
  const source = prefix === undefined ? on.change.root : join(on.root, prefix)
  let artifacts = ''

  if (found !== undefined && prefix !== undefined) {
    const target = join(found.path, prefix)

    if ((await $.fs.exists(marker)) || !(await $.fs.exists(target))) {
      artifacts = 'artefatos serão copiados'
    } else {
      const told = await compare($, source, target)
      artifacts = told === 'differs' ? 'artefatos diferem dos locais' : told === 'unknown' ? 'não consegui comparar os artefatos' : ''
    }
  }

  return { main, tree: found?.path, prefix, source, marker, keep, artifacts }
}

// A toast's box holds some 120 characters: a path beside the main tree is told
// as `../app-feat-x`, and each path has a toast of its own, on show for longer.
const PATH_MS = 12000

const shorten = (text: string, main: string): string => (dirname(main) === '' ? text : text.replaceAll(`${dirname(main)}/`, '../'))

/** What there is before anything is made; undefined (and a toast) when the change cannot go to a worktree. */
export async function lookTree($: Engine, on: TreeAsk): Promise<Look | undefined> {
  try {
    return await look($, on)
  } catch (error) {
    $.ui.toast(`${ICON.warn} ${error instanceof Stop ? error.message : String(error)}`)

    return undefined
  }
}

// ── The session (D4) ────────────────────────────────────────────────────────

/** Where the session opens: beside this herdr pane, or in a terminal window. */
export type Place = { kind: 'herdr'; pane: string } | { kind: 'terminal' }

/** Checks `claude` and the place before anything is made. */
export async function findPlace($: Engine, root: string): Promise<Place> {
  must('não consegui rodar o claude', await run($, ['claude', '--version'], root, PROBE_MS))
  const pane = await $.env.get('HERDR_PANE_ID')

  if (pane !== undefined && pane !== '' && (await run($, ['herdr', 'pane', 'get', pane], root, PROBE_MS)).exitCode === 0) {
    return { kind: 'herdr', pane }
  }
  must('falta o setsid (util-linux)', await run($, ['setsid', '--version'], root, PROBE_MS))
  // Only builds the command line: fails with no terminal, or with one that takes no --dir.
  must(
    'falta um terminal que abra numa pasta (xdg-terminal-exec com --dir)',
    await run($, ['xdg-terminal-exec', '--print-cmd', `--dir=${root}`, 'claude'], root, PROBE_MS),
  )

  return { kind: 'terminal' }
}

// The new session must not take itself for a child of this one.
const SESSION_VARS = ['CLAUDECODE', 'CLAUDE_CODE_CHILD_SESSION', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']

/** Opens a Claude Code session in `folder` with `ask` as its first prompt; it outlives this one. */
export async function launchClaude($: Engine, place: Place, folder: string, ask: string): Promise<void> {
  if (place.kind === 'terminal') {
    // setsid lets go of the window, and the closed output keeps run() from waiting for it.
    must(
      'terminal',
      await run(
        $,
        [
          'sh', '-c', 'exec setsid -f "$@" >/dev/null 2>&1', 'sh',
          'env', ...SESSION_VARS.flatMap(name => ['-u', name]),
          'xdg-terminal-exec', `--dir=${folder}`, 'claude', ask,
        ],
        folder,
      ),
    )

    return
  }
  const split = must(
    'herdr',
    await run($, ['herdr', 'pane', 'split', place.pane, '--direction', 'right', '--cwd', folder, '--no-focus']),
  )
  const id = /"pane_id":"([^"]+)"/.exec(split.stdout)?.[1]

  if (id === undefined) {
    throw new Stop('herdr não disse qual pane abriu')
  }
  const started = await run($, ['herdr', 'pane', 'run', id, `claude ${shellQuote(ask)}`])

  if (started.exitCode !== 0) {
    await run($, ['herdr', 'pane', 'close', id])
    must('herdr', started)
  }
}

// ── The worktree and its artifacts (D1, D2) ─────────────────────────────────

/** Copies the change's folder; the marker stays behind when it does not end. */
async function copy($: Engine, from: Look, target: string): Promise<void> {
  must('mkdir', await run($, ['mkdir', '-p', dirname(target)]))
  must('não consegui copiar os artefatos', await run($, ['cp', '-R', from.source, target], undefined, COPY_MS))
  must('não consegui apagar a marca de preparo', await run($, ['rm', '-f', from.marker]))
}

async function mark($: Engine, from: Look): Promise<void> {
  must('mkdir', await run($, ['mkdir', '-p', from.keep]))
  must('não consegui gravar a marca de preparo', await run($, ['touch', from.marker]))
}

/** What the last toast says besides its reason. */
type Told = { tree: string; backup: string }

async function prepare($: Engine, on: TreeAsk, from: Look, told: Told): Promise<string> {
  const { name } = on.change
  const branch = branchOfChange(name)
  const runner = gitIn($, on.root)
  let isNewBranch = false

  if (from.tree === undefined) {
    const isBranch = (await runner(['show-ref', '--verify', '--quiet', `refs/heads/${branch}`])).exitCode === 0
    const isMarked = !isBranch && from.prefix !== undefined

    if (isMarked) {
      await mark($, from)
    }
    const added = await addWorktree(runner, { main: from.main, branch })

    if (added.kind !== 'done') {
      if (isMarked) {
        await run($, ['rm', '-f', from.marker])
      }
      if (!isBranch) {
        // git leaves the branch it made before refusing the folder; -d drops only a merged one.
        await runner(['branch', '-d', branch])
      }
      throw new Stop(added.kind === 'invalid' ? `${branch} não é um nome de branch válido` : `git worktree: ${gitWhy(added.ran)}`)
    }
    told.tree = added.target
    isNewBranch = added.isNewBranch
  }
  if (from.prefix === undefined) {
    return 'a change fica fora do repositório, nada foi copiado'
  }
  const target = join(told.tree, from.prefix)
  const isThere = await $.fs.exists(target)

  if (isNewBranch || (await $.fs.exists(from.marker))) {
    if (isThere) {
      if (told.tree === from.main || told.tree === on.root) {
        throw new Stop('a worktree da change é a principal ou a desta sessão')
      }
      const backup = join(from.keep, `anterior-${name}-${new Date(await $.clock.now()).toISOString().replace(/[-:.Z]/g, '')}`)
      must('mkdir', await run($, ['mkdir', '-p', from.keep]))
      must('não consegui guardar a pasta anterior', await run($, ['mv', target, backup], undefined, COPY_MS))
      told.backup = backup
    }
    await copy($, from, target)

    // On a branch made just now, what was set aside is only what its commit has.
    if (isNewBranch && told.backup !== '') {
      await run($, ['rm', '-rf', told.backup], undefined, COPY_MS)
      told.backup = ''
    }

    return 'artefatos copiados'
  }
  if (!isThere) {
    await mark($, from)
    await copy($, from, target)

    return 'artefatos copiados'
  }
  if (from.tree === undefined && (await compare($, from.source, target)) !== 'same') {
    throw new Stop(`${branch} já existia, e os artefatos dele diferem dos locais: confira, e w de novo usa os do branch`)
  }

  return 'artefatos de lá mantidos'
}

// The changes being prepared now: a press meanwhile opens no second session.
const preparing = new Set<string>()

/** Makes or reuses the worktree, takes the artifacts there and opens the session; told in toasts. */
export async function applyInTree($: Engine, on: TreeAsk, from: Look): Promise<void> {
  const { name } = on.change

  if (preparing.has(name)) {
    return
  }
  preparing.add(name)
  const told: Told = { tree: from.tree ?? '', backup: '' }
  const say = (text: string) => $.ui.toast(shorten(text, from.main), { timeoutMs: PATH_MS })

  try {
    await busy($, `preparando a worktree de ${name}…`, async () => {
      try {
        const place = await findPlace($, on.root)
        const artifacts = await prepare($, on, from, told)
        const inside = await insideOf($, on.root, on.specRoot)
        const folder = join(told.tree, inside ?? '')
        const status = await run($, ['openspec', 'status', '--change', name, '--json'], folder)

        if (status.exitCode !== 0) {
          throw new Stop(`o openspec não encontrou ${name} na worktree`)
        }
        await launchClaude($, place, folder, applyInTreeAsk(name))
        say(`${ICON.trees} sessão pedida em ${told.tree}: ${artifacts}`)
      } catch (error) {
        say(`${ICON.warn} ${error instanceof Stop ? error.message : String(error)}`)

        if (told.tree !== '') {
          say(`${ICON.trees} a worktree está em ${told.tree}`)
        }
      }
      if (told.backup !== '') {
        say(`${ICON.archive} pasta anterior guardada em ${told.backup}`)
      }
    })
  } finally {
    preparing.delete(name)
  }
}
