// git.ts: everything the pane asks of git, and what it reads back. The parts
// that take no engine (the parsers, the commands through a `Git` runner) are
// tested on their own in tests/git.test.ts, with a fake runner.
import type { EngineInterface } from 'claude-code'

import type { Change, CleanupEntry, CommitEntry, Operation, Repo, StashEntry, TagEntry, Worktree } from '../types'
import { ICON } from './icons.js'
import { join } from './paths.js'
import { changeOfBranch, readGoal, specContextOf } from './spec/context.js'

type Engine = EngineInterface

// The branches the git tab offers to merge, the most recently touched first.
export const MAX_BRANCHES = 8
export const MAX_DIFF_LINES = 400
export const MAX_PROMPT_DIFF = 14000

export type Ran = { exitCode: number; stdout: string; stderr: string }
/** Runs `git <args>` in one folder. The real one is `gitIn($, root)`. */
export type Git = (args: readonly string[], timeoutMs?: number) => Promise<Ran>
/** Whether a path exists. The real one is `$.fs.exists`. */
export type Exists = (path: string) => Promise<boolean>

export function run($: Engine, argv: readonly string[], cwd?: string, timeoutMs = 20000): Promise<Ran> {
  return (async () => {
    try {
      const init = cwd === undefined || cwd === '' ? { timeoutMs } : { cwd, timeoutMs }
      const { exitCode, stdout, stderr } = await $.process.run(argv, init)

      return { exitCode, stdout, stderr }
    } catch (error) {
      return { exitCode: -1, stdout: '', stderr: String(error) }
    }
  })()
}

/**
 * Every git the pane runs with a file's path goes through here, with
 * `--literal-pathspecs` (change git-literal-pathspecs): a name with `*`, `?`
 * or `[` is that one file, never a pattern that reaches its neighbours. The
 * other git runs (`project/collect.ts`, `issues/gh.ts`, the clone) take no
 * path of a file, and no call here uses magic pathspecs (`:(…)`, `:/`, `:!`).
 */
export function git($: Engine, cwd: string, args: readonly string[], timeoutMs?: number): Promise<Ran> {
  return run($, ['git', '--literal-pathspecs', ...args], cwd, timeoutMs)
}

/** The runner of git in `root`, for the functions below. */
export function gitIn($: Engine, root: string): Git {
  return (args, timeoutMs) => git($, root, args, timeoutMs)
}

export const isStaged = (change: Change): boolean => change.x !== ' ' && change.x !== '?'
export const isUnstaged = (change: Change): boolean => change.y !== ' '
// The pairs `git status` gives a path both sides changed and git could not join.
export const CONFLICT_PAIRS = new Set(['DD', 'AU', 'UD', 'UA', 'DU', 'AA', 'UU'])
export const isConflict = (change: Change): boolean => CONFLICT_PAIRS.has(change.x + change.y)
/** A conflict marker left in a file's text: a line of seven < or >. */
export const hasConflictMarkers = (text: string): boolean => /^(<{7}|>{7})( |$)/m.test(text)

export const parseStatus = (
  stdout: string,
): Pick<Repo, 'branch' | 'hasUpstream' | 'ahead' | 'behind' | 'changes' | 'ignored'> => {
  const parsed = { branch: '', hasUpstream: false, ahead: 0, behind: 0, changes: [] as Change[], ignored: [] as string[] }
  const parts = stdout.split('\0')

  for (let index = 0; index < parts.length; index++) {
    const part = parts[index] ?? ''

    if (part.startsWith('## ')) {
      const head = part.slice(3)
      const name = head.replace(/^No commits yet on /, '').split('...')[0] ?? ''
      parsed.branch = (name.split(' ')[0] ?? '') === 'HEAD' ? 'HEAD solto' : name.split(' ')[0] ?? ''
      parsed.hasUpstream = head.includes('...')
      parsed.ahead = Number(/ahead (\d+)/.exec(head)?.[1] ?? 0)
      parsed.behind = Number(/behind (\d+)/.exec(head)?.[1] ?? 0)
    } else if (part.startsWith('!! ')) {
      parsed.ignored.push(part.slice(3))
    } else if (part.length > 3) {
      const x = part[0] ?? ' '
      const y = part[1] ?? ' '
      parsed.changes.push({ path: part.slice(3), x, y, added: 0, removed: 0 })

      // A rename or copy is followed by the path it came from, in the index's
      // column or the tree's (a `git add -N` read as a rename: ` R`).
      if (x === 'R' || x === 'C' || y === 'R' || y === 'C') {
        index++
      }
    }
  }

  return parsed
}

export const parseWorktrees = (stdout: string, root: string): Worktree[] =>
  stdout
    .split('\n\n')
    .map(block => block.trim())
    .filter(block => block.startsWith('worktree '))
    .map((block, index) => {
      const lines = block.split('\n')
      const path = (lines[0] ?? '').slice('worktree '.length)
      const branchLine = lines.find(line => line.startsWith('branch '))
      const branch =
        branchLine === undefined
          ? lines.includes('bare')
            ? 'bare'
            : 'HEAD solto'
          : branchLine.slice('branch '.length).replace(/^refs\/heads\//, '')

      return { path, branch, isCurrent: path === root, isMain: index === 0 }
    })

// What git leaves in its folder while each operation waits for the person.
export const OPERATION_MARKS: readonly (readonly [string, Exclude<Operation, ''>])[] = [
  ['MERGE_HEAD', 'merge'],
  ['rebase-merge', 'rebase'],
  ['rebase-apply', 'rebase'],
  ['CHERRY_PICK_HEAD', 'cherry-pick'],
  ['REVERT_HEAD', 'revert'],
]

/** The operation that waits for the person in `root`, or '' for none. */
export const readOperation = async (git: Git, exists: Exists, root: string): Promise<Operation> => {
  const ran = await git(['rev-parse', ...OPERATION_MARKS.flatMap(([mark]) => ['--git-path', mark])])
  const paths = ran.exitCode === 0 ? ran.stdout.split('\n').filter(Boolean) : []

  for (const [index, [, operation]] of OPERATION_MARKS.entries()) {
    const path = paths[index]

    const isThere =
      path !== undefined && (await exists(path.startsWith('/') ? path : join(root, path)).catch(() => false))

    if (isThere) {
      return operation
    }
  }

  return ''
}

/** The diff of one path against HEAD (a new file against nothing), cut at MAX_DIFF_LINES. */
export const readDiff = async (git: Git, change: Change | undefined, path: string): Promise<string> => {
  if (path === '') {
    return ''
  }
  const ran =
    change !== undefined && change.x === '?'
      ? await git(['diff', '--no-color', '--no-index', '--', '/dev/null', path])
      : await git(['diff', '--no-color', 'HEAD', '--', path])
  const lines = ran.stdout.split('\n')

  return lines.length > MAX_DIFF_LINES ? `${lines.slice(0, MAX_DIFF_LINES).join('\n')}\n` : ran.stdout
}

// ── Commit message ──────────────────────────────────────────────────────────

export const SYSTEM = [
  'Você escreve mensagens de commit no padrão Conventional Commits, em português do Brasil.',
  'Responda somente com a mensagem, nada antes nem depois.',
  'Primeira linha: tipo(escopo opcional): resumo, no imperativo, em minúsculas, sem ponto final, com até 72 caracteres.',
  'Tipos: feat, fix, refactor, docs, style, test, chore, perf, build, ci.',
  'Só quando a mudança pedir, uma linha em branco e até três tópicos curtos iniciados por "- ".',
  'Sem cercas de código, sem aspas em volta, sem trailers, sem Co-Authored-By e sem citar Claude, IA, assistentes ou ferramentas.',
].join('\n')

/** What is staged: the summary and the diff. */
export const readStaged = async (git: Git): Promise<{ stat: string; diff: string }> => {
  const [stat, diff] = await Promise.all([
    git(['diff', '--cached', '--stat']),
    git(['diff', '--cached', '--no-color']),
  ])

  return { stat: stat.stdout, diff: diff.stdout }
}

/** The prompt for the model, with the diff cut at MAX_PROMPT_DIFF. */
export const buildPrompt = (stat: string, diff: string, spec?: { name: string; goal: string }): string => {
  const body = diff.length > MAX_PROMPT_DIFF ? `${diff.slice(0, MAX_PROMPT_DIFF)}\n[diff cortado]` : diff
  const change =
    spec === undefined
      ? ''
      : `Change do OpenSpec: ${spec.name}\n${spec.goal === '' ? '' : `Objetivo da change: ${spec.goal}\n`}Use o objetivo para escolher o tipo e o escopo, sem citar o OpenSpec.\n`

  return `${change}Resumo:\n${stat}\nDiff staged:\n${body}`
}

/** The model's answer as a commit message: no code fences, no Co-Authored-By. */
export const cleanMessage = (text: string): string =>
  text
    .replace(/^```[a-z]*\n?/i, '')
    .replace(/\n?```\s*$/, '')
    .split('\n')
    .filter(line => !/^\s*co-authored-by:/i.test(line))
    .join('\n')
    .trim()

export function generateMessage($: Engine, root: string, branch = ''): Promise<string | undefined> {
  return (async () => {
    const { stat, diff } = await readStaged(gitIn($, root))
    const spec = await specContextOf($, root, branch)
    const answer = await $.model.complete({
      model: 'haiku',
      system: SYSTEM,
      prompt: buildPrompt(stat, diff, spec),
      maxTokens: 400,
      timeoutMs: 45000,
    })

    if (!answer.isAnswered) {
      $.ui.toast(`${ICON.warn} não consegui gerar a mensagem (${answer.reason})`)

      return undefined
    }

    return cleanMessage(answer.text)
  })()
}

// ── Operations ──────────────────────────────────────────────────────────────
// Each one runs what the pane asks and gives back what git said: telling the
// person (toasts), the two presses and reading again stay with the pane.

export const stage = (git: Git, path: string): Promise<Ran> => git(['add', '--', path])
export const unstage = (git: Git, path: string): Promise<Ran> => git(['restore', '--staged', '--', path])
export const stageAll = (git: Git): Promise<Ran> => git(['add', '-A'])
export const unstageAll = (git: Git): Promise<Ran> => git(['restore', '--staged', '--', '.'])
export const commit = (git: Git, message: string): Promise<Ran> => git(['commit', '-m', message], 60000)

/** A branch without an upstream gets one on origin. */
export const push = (git: Git, on: { hasUpstream: boolean; branch: string }): Promise<Ran> =>
  git(on.hasUpstream ? ['push'] : ['push', '-u', 'origin', on.branch], 120000)

export const fetchAll = (git: Git): Promise<Ran> => git(['fetch', '--all', '--prune'], 120000)
/** Merge, not rebase, and git's own message. */
export const pull = (git: Git): Promise<Ran> => git(['pull', '--no-rebase', '--no-edit'], 120000)
export type MergeMode = 'default' | 'no-ff' | 'squash' | 'ff-only' | 'no-commit'

/**
 * Merges `branch` into the current one: plain, --no-ff, --squash (staged, no
 * commit), --ff-only, or --no-commit --no-ff (stopped before the commit, the
 * merge waiting for continuar).
 */
export const merge = (git: Git, branch: string, mode: MergeMode = 'default'): Promise<Ran> =>
  git(
    mode === 'no-ff'
      ? ['merge', '--no-ff', '--no-edit', branch]
      : mode === 'squash'
        ? ['merge', '--squash', branch]
        : mode === 'ff-only'
          ? ['merge', '--ff-only', branch]
          : mode === 'no-commit'
            ? ['merge', '--no-commit', '--no-ff', branch]
            : ['merge', '--no-edit', branch],
    120000,
  )

/** Rebases the current branch onto `branch`. */
export const rebase = (git: Git, branch: string): Promise<Ran> => git(['rebase', branch], 120000)

/** Skips the commit a rebase stopped on. */
export const skip = (git: Git, operation: Operation): Promise<Ran> => git(['-c', 'core.editor=true', operation, '--skip'], 120000)

/** Continues the operation with git's own message: an editor would hang the pane. */
export const proceed = (git: Git, operation: Operation): Promise<Ran> =>
  git(operation === 'merge' ? ['commit', '--no-edit'] : ['-c', 'core.editor=true', operation, '--continue'], 120000)

export const abort = (git: Git, operation: Operation): Promise<Ran> => git([operation, '--abort'], 60000)

/**
 * Keeps one side of a conflicted file whole. A side that deleted the file
 * keeps the deletion (rm); otherwise checkout that side, then add. Gives back
 * the step that failed, or the last one.
 */
export const keepSide = async (
  git: Git,
  change: Change,
  side: 'ours' | 'theirs',
): Promise<{ step: 'rm' | 'checkout' | 'add'; ran: Ran }> => {
  const isDeleted = side === 'ours' ? change.x === 'D' : change.y === 'D'

  if (isDeleted) {
    return { step: 'rm', ran: await git(['rm', '--quiet', '--', change.path]) }
  }
  const checkedOut = await git(['checkout', `--${side}`, '--', change.path])

  if (checkedOut.exitCode !== 0) {
    return { step: 'checkout', ran: checkedOut }
  }

  return { step: 'add', ran: await git(['add', '--', change.path]) }
}

export const markResolved = (git: Git, path: string): Promise<Ran> => git(['add', '-A', '--', path])

export type Added = { kind: 'invalid' } | { kind: 'failed'; ran: Ran } | { kind: 'done'; target: string; isNewBranch: boolean }

/** A worktree beside the main one (`<main>-<branch>`), on the branch if it exists, else on a new one. */
export const addWorktree = async (git: Git, on: { main: string; branch: string }): Promise<Added> => {
  const { main, branch } = on
  const valid = await git(['check-ref-format', '--branch', branch])

  if (valid.exitCode !== 0) {
    return { kind: 'invalid' }
  }
  const target = `${main}-${branch.replaceAll('/', '-')}`
  const exists = await git(['show-ref', '--verify', '--quiet', `refs/heads/${branch}`])
  const isNewBranch = exists.exitCode !== 0
  const added = await git(
    isNewBranch ? ['worktree', 'add', '-b', branch, target] : ['worktree', 'add', target, branch],
    120000,
  )

  return added.exitCode === 0 ? { kind: 'done', target, isNewBranch } : { kind: 'failed', ran: added }
}

/** No --force: git refuses a worktree that holds work. */
/** Never forced unless asked: git refuses a worktree that holds work. */
export const removeWorktree = (git: Git, path: string, force = false): Promise<Ran> =>
  git(force ? ['worktree', 'remove', '--force', path] : ['worktree', 'remove', path], 60000)

/** git's refusal of a worktree with changes: the second pair of presses forces it. */
export const isDirtyRefusal = (ran: Ran): boolean => /modified or untracked files|is dirty|--force/i.test(ran.stderr)

// ── Branches (ported from the OpenCode ec-studio, src/git.ts) ───────────────

export const switchBranch = (git: Git, branch: string): Promise<Ran> => git(['switch', branch], 60000)

/** A remote branch: a local one that tracks it, then switched to. */
export const trackBranch = (git: Git, remoteRef: string): Promise<Ran> => git(['switch', '--track', remoteRef], 60000)

export type BranchCreated = { kind: 'invalid' } | { kind: 'exists' } | { kind: 'failed'; ran: Ran } | { kind: 'done'; branch: string }

/** Makes a branch and switches to it; refuses a bad name or one that exists. */
export const createBranch = async (git: Git, name: string): Promise<BranchCreated> => {
  if ((await git(['check-ref-format', '--branch', name])).exitCode !== 0) {
    return { kind: 'invalid' }
  }
  if ((await git(['show-ref', '--verify', '--quiet', `refs/heads/${name}`])).exitCode === 0) {
    return { kind: 'exists' }
  }
  const created = await git(['switch', '-c', name], 60000)

  return created.exitCode === 0 ? { kind: 'done', branch: name } : { kind: 'failed', ran: created }
}

export type BranchRenamed = { kind: 'invalid' } | { kind: 'failed'; ran: Ran } | { kind: 'done'; branch: string }

export const renameBranch = async (git: Git, oldName: string, newName: string): Promise<BranchRenamed> => {
  if ((await git(['check-ref-format', '--branch', newName])).exitCode !== 0) {
    return { kind: 'invalid' }
  }
  const renamed = await git(['branch', '-m', oldName, newName], 60000)

  return renamed.exitCode === 0 ? { kind: 'done', branch: newName } : { kind: 'failed', ran: renamed }
}

export const isBranchMerged = async (git: Git, branch: string): Promise<boolean> =>
  (await git(['merge-base', '--is-ancestor', branch, 'HEAD'])).exitCode === 0

export type BranchDeleted = { kind: 'done' } | { kind: 'unmerged'; ran: Ran } | { kind: 'failed'; ran: Ran }

/** `-d`; a branch git refuses as not merged says so, for a forced `-D` after. */
export const deleteBranch = async (git: Git, branch: string, force = false): Promise<BranchDeleted> => {
  const ran = await git(['branch', force ? '-D' : '-d', branch], 60000)

  if (ran.exitCode === 0) {
    return { kind: 'done' }
  }
  if (!force && !(await isBranchMerged(git, branch))) {
    return { kind: 'unmerged', ran }
  }

  return { kind: 'failed', ran }
}

/** Local branches other than the current one and remote ones, most recent first. */
export const parseAllBranches = (stdout: string, current: string): { local: string[]; remote: string[] } => {
  const local: string[] = []
  const remote: string[] = []

  for (const line of stdout.split('\n')) {
    const [full, short] = line.split('\t')

    if (full === undefined || short === undefined || short === '') continue
    if (full.startsWith('refs/heads/')) {
      if (short !== current) local.push(short)
    } else if (full.startsWith('refs/remotes/') && !short.endsWith('/HEAD') && short.includes('/')) {
      // A remote branch whose local copy exists is that local branch already.
      remote.push(short)
    }
  }
  const locals = new Set([...local, current])

  return { local, remote: remote.filter(ref => !locals.has(ref.slice(ref.indexOf('/') + 1))) }
}

// ── Stash, discard and commits ──────────────────────────────────────────────

export const parseStashes = (stdout: string): StashEntry[] =>
  stdout
    .split('\n')
    .filter(line => line.trim() !== '')
    .map(line => {
      const tab = line.indexOf('\t')

      return tab === -1 ? { ref: line.trim(), message: '' } : { ref: line.slice(0, tab).trim(), message: line.slice(tab + 1).trim() }
    })

/** Keeps everything, untracked files too. */
export const stashPush = (git: Git): Promise<Ran> => git(['stash', 'push', '-u'], 60000)
export const stashPop = (git: Git, ref?: string): Promise<Ran> => git(ref === undefined ? ['stash', 'pop'] : ['stash', 'pop', ref], 60000)
export const stashApply = (git: Git, ref: string): Promise<Ran> => git(['stash', 'apply', ref], 60000)
export const stashDrop = (git: Git, ref: string): Promise<Ran> => git(['stash', 'drop', ref], 60000)

/**
 * A file new to git: untracked (`??`), or marked with `git add -N` (` A`, or
 * ` R` when git reads it as a rename), whose entry in the index is empty
 * (change discard-intent-to-add, D2).
 */
export const isNewFile = (change: Pick<Change, 'x' | 'y'>): boolean => change.x === '?' || (change.x === ' ' && (change.y === 'A' || change.y === 'R'))

/**
 * Drops the tree's changes of one file, never what another file has in the
 * index. A new file is deleted: `clean` when untracked, `rm -f` when marked
 * with `git add -N`, whose empty entry `restore` would copy over it (issue #3).
 */
export const discardChange = (git: Git, change: Change): Promise<Ran> =>
  change.x === '?'
    ? git(['clean', '-f', '--', change.path], 30000)
    : isNewFile(change)
      ? git(['rm', '-f', '--', change.path], 30000)
      : git(['restore', '--worktree', '--', change.path], 30000)

/** `git log --format=%h\t%ar\t%s`, one commit a line. */
export const parseCommits = (stdout: string): CommitEntry[] =>
  stdout
    .split('\n')
    .filter(line => line.trim() !== '')
    .map(line => {
      const [hash = '', age = '', ...rest] = line.split('\t')

      return { hash: hash.trim(), age: age.trim(), subject: rest.join('\t').trim() }
    })
    .filter(entry => entry.hash !== '')

export const MAX_COMMITS = 10

// ── Remotes (change git-tab-more-features, D13) ─────────────────────────────

/**
 * The remote an action uses when the person names none: the current branch's
 * upstream's, else origin, else the only one; '' when none can be chosen.
 */
export const defaultRemote = (on: { upstreamRemote: string; remoteNames: readonly string[] }): string =>
  on.upstreamRemote !== '' && on.remoteNames.includes(on.upstreamRemote)
    ? on.upstreamRemote
    : on.remoteNames.includes('origin')
      ? 'origin'
      : on.remoteNames.length === 1
        ? (on.remoteNames[0] ?? '')
        : ''

/**
 * `<remote>/<branch>` split by the longest prefix that names a remote, so a
 * remote with a slash (`team/up`) is one; undefined when none matches.
 */
export const splitRemoteRef = (ref: string, remoteNames: readonly string[]): { remote: string; branch: string } | undefined => {
  const remote = [...remoteNames]
    .filter(name => ref.startsWith(`${name}/`) && ref.length > name.length + 1)
    .sort((a, b) => b.length - a.length)[0]

  return remote === undefined ? undefined : { remote, branch: ref.slice(remote.length + 1) }
}

/** `git remote`, one name a line. */
export const parseRemoteNames = (stdout: string): string[] =>
  stdout
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean)

/**
 * `for-each-ref refs/heads --format=%(refname:short)%09%(upstream:track)%09%(upstream:short)%09%(upstream:remotename)`:
 * the local branches whose upstream is gone, and the current one's upstream.
 */
export const parseTracking = (stdout: string, current: string): { gone: string[]; upstream: string; upstreamRemote: string } => {
  const gone: string[] = []
  let upstream = ''
  let upstreamRemote = ''

  for (const line of stdout.split('\n')) {
    const [name = '', track = '', short = '', remote = ''] = line.split('\t')

    if (name === '') continue
    if (track.includes('gone')) gone.push(name)
    if (name === current) {
      upstream = short
      upstreamRemote = remote
    }
  }

  return { gone, upstream, upstreamRemote }
}

/**
 * The main branch (D3): the remote HEAD of `remote` (`origin/HEAD` → `main`),
 * else a local `main`, else `master`; '' when none, never the current one by
 * default. `symrefs` is `for-each-ref --format=%(refname)%09%(symref:short) refs/remotes`
 * (the full name: git shortens `refs/remotes/origin/HEAD` to `origin`).
 */
export const mainBranchOf = (symrefs: string, remote: string, locals: readonly string[], current: string): string => {
  const all = new Set([...locals, current])
  const heads = symrefs
    .split('\n')
    .map(line => line.split('\t'))
    .map(([name = '', target = '']) => [name.replace(/^refs\/remotes\//, ''), target] as const)
    .filter(([name = '', target = '']) => name.endsWith('/HEAD') && target !== '')
  const head = heads.find(([name = '']) => name === `${remote}/HEAD`) ?? (remote === '' ? heads[0] : undefined)
  const target = head?.[1] ?? ''

  if (head !== undefined && target !== '') {
    // The remote is the name less its /HEAD: a remote with a slash stays whole.
    const of = head[0].slice(0, -'/HEAD'.length)
    const local = target.startsWith(`${of}/`) ? target.slice(of.length + 1) : target

    return all.has(local) ? local : target
  }

  return all.has('main') ? 'main' : all.has('master') ? 'master' : ''
}

/** `tag --sort=-creatordate --format=%(refname:short)%09%(creatordate:relative)`, the 10 newest. */
export const parseTags = (stdout: string): TagEntry[] =>
  stdout
    .split('\n')
    .filter(line => line.trim() !== '')
    .map(line => {
      const [name = '', age = ''] = line.split('\t')

      return { name: name.trim(), age: age.trim() }
    })
    .filter(tag => tag.name !== '')
    .slice(0, MAX_TAGS)

export const MAX_TAGS = 10

// ── Revert, amend and cherry-pick (D9) ──────────────────────────────────────

/** A merge commit has more than one parent: `rev-list --parents -n 1` lists them after it. */
export const isMergeCommit = async (git: Git, hash: string): Promise<boolean> =>
  (await git(['rev-list', '--parents', '-n', '1', hash])).stdout.trim().split(/\s+/).length > 2

/** A commit that undoes `hash`, with git's own message. */
export const revertCommit = (git: Git, hash: string): Promise<Ran> => git(['revert', '--no-edit', hash], 120000)

/** The last commit is on some remote branch known since the last fetch. */
export const isHeadPushed = async (git: Git): Promise<boolean> => {
  const ran = await git(['branch', '-r', '--contains', 'HEAD'])

  return ran.exitCode === 0 && ran.stdout.trim() !== ''
}

/** Joins what is staged to the last commit; a message replaces its own. */
export const amend = (git: Git, message = ''): Promise<Ran> =>
  git(message.trim() === '' ? ['commit', '--amend', '--no-edit'] : ['commit', '--amend', '-m', message.trim()], 60000)

/** The commits of `branch` the current one lacks (`HEAD..branch`), the newest 20. */
export const branchOnlyCommits = async (git: Git, branch: string): Promise<{ commits: CommitEntry[]; ran: Ran }> => {
  const ran = await git(['log', '--format=%h\t%ar\t%s', '-20', `HEAD..${branch}`, '--'])

  return { commits: ran.exitCode === 0 ? parseCommits(ran.stdout) : [], ran }
}

export const cherryPick = (git: Git, hash: string): Promise<Ran> => git(['cherry-pick', hash], 120000)

// ── Remote branches, cleanup and upstream (D3, D4) ──────────────────────────

export type RemoteDeleted =
  | { kind: 'refused'; why: string }
  | { kind: 'failed'; ran: Ran }
  | { kind: 'done'; remote: string; branch: string; hash: string }

/**
 * Deletes `<remote>/<branch>` on the remote, split by the longest remote
 * prefix. The hash it had is read first, for the person to recreate it.
 */
export const deleteRemoteBranch = async (git: Git, remoteRef: string, remoteNames: readonly string[]): Promise<RemoteDeleted> => {
  const split = splitRemoteRef(remoteRef, remoteNames)

  if (split === undefined) {
    return { kind: 'refused', why: `${remoteRef} não é de um remoto conhecido` }
  }
  if (split.branch === 'HEAD') {
    return { kind: 'refused', why: `${remoteRef} não é um branch` }
  }
  const hash = (await git(['rev-parse', '--short', `refs/remotes/${remoteRef}`])).stdout.trim()
  const ran = await git(['push', split.remote, '--delete', `refs/heads/${split.branch}`], 120000)

  return ran.exitCode === 0 ? { kind: 'done', ...split, hash } : { kind: 'failed', ran }
}

/**
 * The cleanup list (D3): the local branches merged into the main one, and the
 * `[gone]` ones, each with why; never the current one, the main one, or one
 * on the main one's commit (made from it just now). Undefined without a main
 * branch to compare with.
 */
export const readCleanup = async (
  git: Git,
  on: { branch: string; mainBranch: string; gone: readonly string[] },
): Promise<CleanupEntry[] | undefined> => {
  if (on.mainBranch === '') {
    return undefined
  }
  const [merged, heads, main] = await Promise.all([
    git(['branch', '--merged', on.mainBranch, '--format=%(refname:short)']),
    git(['for-each-ref', '--format=%(refname:short)\t%(objectname)', 'refs/heads']),
    git(['rev-parse', '--verify', '--quiet', `${on.mainBranch}^{commit}`]),
  ])
  const hashOf = new Map(
    heads.stdout
      .split('\n')
      .map(line => line.split('\t'))
      .filter(([name = '']) => name !== '')
      .map(([name = '', hash = '']) => [name, hash.trim()] as const),
  )
  const mainHash = main.stdout.trim()
  const isMerged = new Set(merged.exitCode === 0 ? merged.stdout.split('\n').map(line => line.trim()).filter(Boolean) : [])
  const mainLocal = on.mainBranch.includes('/') && !hashOf.has(on.mainBranch) ? on.mainBranch.slice(on.mainBranch.indexOf('/') + 1) : on.mainBranch
  const names = [...new Set([...isMerged, ...on.gone])].filter(name =>
    name !== on.branch && name !== on.mainBranch && name !== mainLocal && hashOf.has(name) && (mainHash === '' || hashOf.get(name) !== mainHash),
  )

  return names.sort().map(name => ({
    branch: name,
    reason: isMerged.has(name) && on.gone.includes(name) ? 'mesclada · [gone]' : isMerged.has(name) ? 'mesclada' : '[gone]',
  }))
}

/** The branch is contained in `main`: deleting it loses no commit. */
export const isContainedIn = async (git: Git, branch: string, main: string): Promise<boolean> =>
  (await git(['merge-base', '--is-ancestor', branch, main])).exitCode === 0

/** The armed key of `todas`: the names it saw, sorted. */
export const cleanupAllKey = (list: readonly CleanupEntry[]): string => `clall:${list.map(one => one.branch).sort().join(',')}`

/** `apagar <N> branches (<até 3 nomes>, …)`. */
export const cleanupAllWords = (list: readonly CleanupEntry[]): string => {
  const names = list.map(one => one.branch).sort()

  return `apagar ${names.length} ${names.length === 1 ? 'branch' : 'branches'} (${names.slice(0, 3).join(', ')}${names.length > 3 ? ', …' : ''})`
}

/** `2 apagadas`, `1 apagada, 1 recusada`. */
export const cleanupTally = (deleted: number, refused: number): string =>
  [`${deleted} ${deleted === 1 ? 'apagada' : 'apagadas'}`, ...(refused > 0 ? [`${refused} ${refused === 1 ? 'recusada' : 'recusadas'}`] : [])].join(', ')

export type UpstreamSet =
  | { kind: 'refused'; why: string }
  | { kind: 'failed'; what: string; ran: Ran }
  | { kind: 'tracked'; target: string }
  | { kind: 'pushed'; remote: string; branch: string }

/**
 * The current branch's upstream (D4): `<remoto>/<nome>` followed when the
 * remote has it, else made by a push with upstream. A remote `git remote`
 * does not list is refused before any network.
 */
export const setUpstream = async (git: Git, target: string, remoteNames: readonly string[]): Promise<UpstreamSet> => {
  const wanted = target.trim()

  if (remoteNames.length === 0) {
    return { kind: 'refused', why: 'não há remoto definido' }
  }
  const split = splitRemoteRef(wanted, remoteNames)

  if (split === undefined) {
    return { kind: 'refused', why: `"${wanted}" não é <remoto>/<branch> de um remoto que existe (${remoteNames.join(', ')})` }
  }
  const { remote, branch } = split
  const look = await git(['ls-remote', '--exit-code', '--heads', remote, `refs/heads/${branch}`], 30000)

  if (look.exitCode === 0) {
    // The remote-tracking ref may not be here yet: fetched first, so git can follow it.
    const fetched = await git(['fetch', remote, `refs/heads/${branch}:refs/remotes/${remote}/${branch}`], 120000)

    if (fetched.exitCode !== 0) return { kind: 'failed', what: 'fetch', ran: fetched }
    const ran = await git(['branch', `--set-upstream-to=${remote}/${branch}`], 30000)

    return ran.exitCode === 0 ? { kind: 'tracked', target: `${remote}/${branch}` } : { kind: 'failed', what: 'branch --set-upstream-to', ran }
  }
  // 2: the remote answered and has no such branch; anything else is a failure to ask.
  if (look.exitCode !== 2) {
    return { kind: 'failed', what: 'ls-remote', ran: look }
  }
  const pushed = await git(['push', '-u', remote, `HEAD:refs/heads/${branch}`], 120000)

  return pushed.exitCode === 0 ? { kind: 'pushed', remote, branch } : { kind: 'failed', what: 'push -u', ran: pushed }
}

// ── Clone (D5) ──────────────────────────────────────────────────────────────

export type CloneTarget =
  | { kind: 'refused'; why: string }
  | { kind: 'needs-gh' }
  | { kind: 'ok'; name: string; dest: string; argv: string[] }

/** How long a clone may run: 10 minutes. */
export const CLONE_MS = 600000

const SHORT_NAME = /^[\w.-]+\/[\w.-]+$/
const SCP_LIKE = /^[\w.-]+@[\w.-]+:[^\s]+$/
const URL_LIKE = /^(https?|ssh):\/\/[^\s]+$/

/**
 * What a clone of `typed` runs, into `<base>/<nome>`: `dono/repo` and a
 * GitHub target by `gh` (when it is here), anything else accepted by `git
 * clone --`. Refused before anything runs: an option (`-…`), `ext::`, a local
 * path, a name that is not a plain folder name.
 */
export const cloneTarget = (typed: string, base: string, hasGh: boolean): CloneTarget => {
  const target = typed.trim()
  const isShort = SHORT_NAME.test(target) && !target.startsWith('.')

  if (target.startsWith('-') || !(isShort || SCP_LIKE.test(target) || URL_LIKE.test(target))) {
    return { kind: 'refused', why: `"${target}" não é uma URL (https://, ssh://, git@host:caminho) nem dono/repo` }
  }
  const tail = target.replace(/[/]+$/, '').split(/[/:]/).at(-1) ?? ''
  const name = tail.replace(/\.git$/, '')

  if (!/^[A-Za-z0-9._-]+$/.test(name) || name === '.' || name === '..') {
    return { kind: 'refused', why: `"${target}" não termina num nome de pasta válido` }
  }
  const isGitHub =
    isShort ||
    /^https?:\/\/(www\.)?github\.com\//.test(target) ||
    /^ssh:\/\/git@github\.com\//.test(target) ||
    target.startsWith('git@github.com:')

  if (isShort && !hasGh) {
    return { kind: 'needs-gh' }
  }
  const dest = `${base.replace(/\/+$/, '')}/${name}`
  // gh passes what follows its own `--` to git as options: the target, checked above, goes before.
  const argv = isGitHub && hasGh ? ['gh', 'repo', 'clone', target, dest] : ['git', 'clone', '--', target, dest]

  return { kind: 'ok', name, dest, argv }
}

// ── Merge preview (D6) ──────────────────────────────────────────────────────

export const PREVIEW_MS = 20000

export type Foreseen = { kind: 'clean' | 'conflicts' | 'unsupported' | 'failed'; files: string[]; error: string }

/**
 * What a merge of `branch` into HEAD would leave, foreseen by `merge-tree
 * --write-tree`: it writes objects (gone at the next gc) and touches no tree,
 * index, HEAD or ref. Exit 0: clean; 1: the tree, then the conflicted paths
 * up to an empty line. A git before 2.38 answers with its usage (exit 129, in
 * any language); out of time, or that, reads as unsupported.
 */
export const previewMerge = async (git: Git, branch: string): Promise<Foreseen> => {
  const ran = await git(['merge-tree', '--write-tree', '--name-only', '--no-messages', 'HEAD', branch], PREVIEW_MS)

  if (ran.exitCode === 0) {
    return { kind: 'clean', files: [], error: '' }
  }
  if (ran.exitCode === 1) {
    const [, ...rest] = ran.stdout.split('\n')
    const end = rest.indexOf('')
    const files = [...new Set((end === -1 ? rest : rest.slice(0, end)).map(line => line.trim()).filter(Boolean))]

    return { kind: 'conflicts', files, error: '' }
  }
  if (ran.exitCode === 129 || ran.exitCode === -1 || /unknown option|usage: git merge-tree/i.test(`${ran.stderr}\n${ran.stdout}`)) {
    return { kind: 'unsupported', files: [], error: '' }
  }

  return { kind: 'failed', files: [], error: (ran.stderr.trim() || ran.stdout.trim()).split('\n')[0] ?? '' }
}

// ── The two sides of an operation, for the agent (D7) ───────────────────────

export type Sides =
  | { op: 'merge'; ours: string; theirs: string; oursCommits: string[]; theirsCommits: string[] }
  | { op: 'rebase'; onto: string; branch: string; commit: string }
  | { op: 'cherry-pick' | 'revert'; commit: string; branch: string }

/** Reads a file of the git folder (`rebase-merge/onto`); '' when it is not there. */
export type ReadGitFile = (path: string) => Promise<string>

const firstOut = (ran: Ran): string => (ran.exitCode === 0 ? (ran.stdout.trim().split('\n')[0] ?? '').trim() : '')

/** A commit by a branch's name when one points at it (`feat/x`, `feat/x~2`), else its short hash. */
const nameOf = async (git: Git, rev: string): Promise<string> =>
  firstOut(await git(['name-rev', '--name-only', '--no-undefined', rev])) || firstOut(await git(['rev-parse', '--short', rev])) || rev

const lines = (ran: Ran): string[] => (ran.exitCode === 0 ? ran.stdout.split('\n').map(line => line.trim()).filter(Boolean) : [])

/**
 * What each side of the operation that waits holds, read when the person asks
 * (never in the render): a merge's two branches and their commits since the
 * base (20 each); a rebase's target, the branch replayed and the commit now; a
 * cherry-pick's or revert's commit and the current branch.
 */
export const readSides = async (git: Git, op: Operation, current: string, readGitFile: ReadGitFile): Promise<Sides | undefined> => {
  if (op === 'merge') {
    const theirs = await nameOf(git, 'MERGE_HEAD')
    const base = firstOut(await git(['merge-base', 'HEAD', 'MERGE_HEAD']))
    const [ours, mine] = base === ''
      ? [[], []]
      : await Promise.all([git(['log', '--oneline', '-20', `${base}..HEAD`]), git(['log', '--oneline', '-20', `${base}..MERGE_HEAD`])]).then(both => both.map(lines))

    return { op, ours: current, theirs, oursCommits: ours ?? [], theirsCommits: mine ?? [] }
  }
  if (op === 'rebase') {
    const at = async (name: string) => ((await readGitFile(`rebase-merge/${name}`)) || (await readGitFile(`rebase-apply/${name}`))).trim()
    const ontoHash = await at('onto')
    const head = await at('head-name')

    return {
      op,
      onto: ontoHash === '' ? '?' : await nameOf(git, ontoHash),
      branch: head.replace(/^refs\/heads\//, '') || current,
      commit: firstOut(await git(['log', '-1', '--format=%h %s', 'REBASE_HEAD'])),
    }
  }
  if (op === 'cherry-pick' || op === 'revert') {
    return { op, commit: firstOut(await git(['log', '-1', '--format=%h %s', op === 'cherry-pick' ? 'CHERRY_PICK_HEAD' : 'REVERT_HEAD'])), branch: current }
  }

  return undefined
}

// ── The merge commit's message (D8) ─────────────────────────────────────────

/** The commits a merge brings at most, by subject. */
export const MAX_MERGE_SUBJECTS = 30

export const MERGE_SYSTEM = `${SYSTEM}\nÉ um commit de merge: o resumo diz o que entra.`

/** The prompt of a merge's message: who comes in, its commits, the summary, the change of feat/<change>. */
export const buildMergePrompt = (on: {
  theirs: string
  ours: string
  subjects: readonly string[]
  stat: string
  spec?: { name: string; goal: string }
}): string => {
  const change =
    on.spec === undefined
      ? ''
      : `Change do OpenSpec: ${on.spec.name}\n${on.spec.goal === '' ? '' : `Objetivo da change: ${on.spec.goal}\n`}Use o objetivo para escolher o tipo e o escopo, sem citar o OpenSpec.\n`
  const subjects = on.subjects.slice(0, MAX_MERGE_SUBJECTS)

  return `${change}Merge de ${on.theirs} em ${on.ours}.\nCommits que entram (${subjects.length}):\n${subjects.map(subject => `- ${subject}`).join('\n')}\nResumo das mudanças:\n${on.stat}`
}

/** What a merge that waits brings: who, the subjects of its commits (30 at most), the staged summary. */
export const readIncoming = async (git: Git): Promise<{ theirs: string; subjects: string[]; stat: string }> => {
  const [theirs, log, stat] = await Promise.all([
    nameOf(git, 'MERGE_HEAD'),
    git(['log', '--format=%s', `-${MAX_MERGE_SUBJECTS}`, 'HEAD..MERGE_HEAD']),
    git(['diff', '--cached', '--stat']),
  ])

  return { theirs, subjects: lines(log), stat: stat.stdout }
}

export function generateMergeMessage($: Engine, root: string, ours: string): Promise<string | undefined> {
  return (async () => {
    const incoming = await readIncoming(gitIn($, root))
    // Only the branch that comes in names a change (feat/<change>): not the one in execution.
    const name = changeOfBranch(incoming.theirs)
    const goal = name === '' ? undefined : await readGoal($, root, name)
    const spec = goal === undefined ? undefined : { name, goal }
    const answer = await $.model.complete({
      model: 'haiku',
      system: MERGE_SYSTEM,
      prompt: buildMergePrompt({ ...incoming, ours, spec }),
      maxTokens: 400,
      timeoutMs: 45000,
    })

    if (!answer.isAnswered) {
      $.ui.toast(`${ICON.warn} não consegui gerar a mensagem (${answer.reason})`)

      return undefined
    }

    return cleanMessage(answer.text)
  })()
}

// ── Tags (D10) ──────────────────────────────────────────────────────────────

export type TagCreated = { kind: 'invalid' } | { kind: 'exists' } | { kind: 'failed'; ran: Ran } | { kind: 'done'; name: string }

/** A lightweight tag on HEAD; an invalid name or one that exists is refused. */
export const createTag = async (git: Git, typed: string): Promise<TagCreated> => {
  const name = typed.trim()

  if (name === '' || name.startsWith('-') || (await git(['check-ref-format', `refs/tags/${name}`])).exitCode !== 0) {
    return { kind: 'invalid' }
  }
  if ((await git(['rev-parse', '-q', '--verify', `refs/tags/${name}`])).exitCode === 0) {
    return { kind: 'exists' }
  }
  const ran = await git(['tag', name])

  return ran.exitCode === 0 ? { kind: 'done', name } : { kind: 'failed', ran }
}

/** Sends one tag to `remote`, by its full name: never read as an option. */
export const pushTag = (git: Git, remote: string, name: string): Promise<Ran> => git(['push', remote, `refs/tags/${name}`], 120000)

// ── A file's history and blame (D11) ────────────────────────────────────────

export const MAX_HISTORY_LINES = 5000

export type FileLook = { kind: 'no-commits' } | { kind: 'failed'; ran: Ran } | { kind: 'done'; text: string }

const hasCommits = async (git: Git, path: string): Promise<boolean> => lines(await git(['log', '-1', '--format=%h', '--', path])).length > 0

/** The last 50 commits that changed `path`, renames followed, each with its diff; cut at 5000 lines. */
export const fileHistory = async (git: Git, path: string): Promise<FileLook> => {
  if (!(await hasCommits(git, path))) {
    return { kind: 'no-commits' }
  }
  const ran = await git(['log', '--follow', '-n', '50', '-p', '--date=short', '--format=commit %h  %ad  %an%n    %s', '--', path], 60000)

  if (ran.exitCode !== 0) {
    return { kind: 'failed', ran }
  }
  const all = ran.stdout.split('\n')

  return {
    kind: 'done',
    text: all.length > MAX_HISTORY_LINES ? `${all.slice(0, MAX_HISTORY_LINES).join('\n')}\n[cortado em ${MAX_HISTORY_LINES} linhas]\n` : ran.stdout,
  }
}

/** `path` line by line, with the hash, author and date that last touched each. */
export const fileBlame = async (git: Git, path: string): Promise<FileLook> => {
  if (!(await hasCommits(git, path))) {
    return { kind: 'no-commits' }
  }
  const ran = await git(['blame', '--date=short', '--', path], 60000)

  return ran.exitCode === 0 ? { kind: 'done', text: ran.stdout } : { kind: 'failed', ran }
}

/** The session file's name for a path: `src/a.ts` → `src__a.ts`. */
export const lookSlug = (path: string): string => path.replace(/^\/+/, '').replace(/\//g, '__')
