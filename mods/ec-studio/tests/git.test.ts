import { expect, test } from 'claude-code/testing'

import {
  abort,
  addWorktree,
  buildPrompt,
  cleanMessage,
  commit,
  fetchAll,
  hasConflictMarkers,
  keepSide,
  markResolved,
  merge,
  parseStatus,
  parseWorktrees,
  proceed,
  pull,
  push,
  readDiff,
  readOperation,
  readStaged,
  removeWorktree,
  stage,
  stageAll,
  unstage,
  unstageAll,
} from '../hooks/git.js'
import type { Git, Ran } from '../hooks/git.js'

// What the pane asks of git, without the pane: a fake runner records each
// call and answers from a table. The argv and timeouts are the ones ec-ide
// 0.8.0 used (design of split-ide-register, decision 3).

type Call = { args: string[]; timeoutMs: number | undefined }

const fake = (answer: (line: string) => Partial<Ran> = () => ({})) => {
  const calls: Call[] = []
  const runner: Git = async (args, timeoutMs) => {
    calls.push({ args: [...args], timeoutMs })

    return { exitCode: 0, stdout: '', stderr: '', ...answer(args.join(' ')) }
  }

  return { calls, runner }
}

// ── Parsers ─────────────────────────────────────────────────────────────────

test('parseStatus: branch, upstream, ahead and behind, and each change', () => {
  const parsed = parseStatus(['## main...origin/main [ahead 2, behind 1]', ' M src/app.ts', '?? solto.txt', ''].join('\0'))

  expect(parsed.branch).toBe('main')
  expect(parsed.hasUpstream).toBe(true)
  expect(parsed.ahead).toBe(2)
  expect(parsed.behind).toBe(1)
  expect(parsed.changes).toEqual([
    { path: 'src/app.ts', x: ' ', y: 'M', added: 0, removed: 0 },
    { path: 'solto.txt', x: '?', y: '?', added: 0, removed: 0 },
  ])
})

test('parseStatus: no commits yet, a detached HEAD, and a rename followed by where it came from', () => {
  expect(parseStatus('## No commits yet on main\0').branch).toBe('main')
  expect(parseStatus('## No commits yet on main\0').hasUpstream).toBe(false)
  expect(parseStatus('## HEAD (no branch)\0').branch).toBe('HEAD solto')

  const renamed = parseStatus(['## main', 'R  novo.ts', 'velho.ts', ' M outro.ts', ''].join('\0'))
  expect(renamed.changes.map(change => change.path)).toEqual(['novo.ts', 'outro.ts'])
})

test('parseWorktrees: the first is the main one; bare and detached ones are named so', () => {
  const trees = parseWorktrees(
    [
      'worktree /repo\nHEAD abc\nbranch refs/heads/main',
      'worktree /repo-x\nHEAD def\nbranch refs/heads/feature/x',
      'worktree /repo-y\nHEAD 123\ndetached',
      'worktree /repo.git\nbare',
      '',
    ].join('\n\n'),
    '/repo-x',
  )

  expect(trees).toEqual([
    { path: '/repo', branch: 'main', isCurrent: false, isMain: true },
    { path: '/repo-x', branch: 'feature/x', isCurrent: true, isMain: false },
    { path: '/repo-y', branch: 'HEAD solto', isCurrent: false, isMain: false },
    { path: '/repo.git', branch: 'bare', isCurrent: false, isMain: false },
  ])
})

// ── readOperation and readDiff ──────────────────────────────────────────────

const MARKS = ['MERGE_HEAD', 'rebase-merge', 'rebase-apply', 'CHERRY_PICK_HEAD', 'REVERT_HEAD']

test('readOperation asks git where each mark lives and names the one that is there', async () => {
  const cases: [string, string][] = [
    ['MERGE_HEAD', 'merge'],
    ['rebase-merge', 'rebase'],
    ['rebase-apply', 'rebase'],
    ['CHERRY_PICK_HEAD', 'cherry-pick'],
    ['REVERT_HEAD', 'revert'],
  ]

  for (const [mark, operation] of cases) {
    const { calls, runner } = fake(() => ({ stdout: MARKS.map(one => `.git/${one}`).join('\n') }))
    const seen: string[] = []
    const found = await readOperation(runner, async path => {
      seen.push(path)

      return path.endsWith(`/${mark}`)
    }, '/repo')

    expect(found).toBe(operation)
    expect(calls[0]).toEqual({ args: ['rev-parse', ...MARKS.flatMap(one => ['--git-path', one])], timeoutMs: undefined })
    // A relative path is joined to the root; an absolute one is kept.
    expect(seen[0]).toBe('/repo/.git/MERGE_HEAD')
  }

  const absolute = fake(() => ({ stdout: MARKS.map(one => `/elsewhere/${one}`).join('\n') }))
  const seen: string[] = []
  expect(await readOperation(absolute.runner, async path => (seen.push(path), false), '/repo')).toBe('')
  expect(seen[0]).toBe('/elsewhere/MERGE_HEAD')
})

test('readOperation: git failing or a check that throws reads as none', async () => {
  const failing = fake(() => ({ exitCode: 128 }))
  expect(await readOperation(failing.runner, async () => true, '/repo')).toBe('')

  const ok = fake(() => ({ stdout: MARKS.map(one => `.git/${one}`).join('\n') }))
  expect(await readOperation(ok.runner, async () => Promise.reject(new Error('EACCES')), '/repo')).toBe('')
})

test('readDiff: against HEAD, a new file against nothing, cut at 400 lines', async () => {
  const tracked = fake(() => ({ stdout: 'diff\n' }))
  expect(await readDiff(tracked.runner, { path: 'a.ts', x: ' ', y: 'M', added: 0, removed: 0 }, 'a.ts')).toBe('diff\n')
  expect(tracked.calls[0]?.args).toEqual(['diff', '--no-color', 'HEAD', '--', 'a.ts'])

  const fresh = fake()
  await readDiff(fresh.runner, { path: 'n.ts', x: '?', y: '?', added: 0, removed: 0 }, 'n.ts')
  expect(fresh.calls[0]?.args).toEqual(['diff', '--no-color', '--no-index', '--', '/dev/null', 'n.ts'])

  const long = fake(() => ({ stdout: Array.from({ length: 500 }, (_, index) => `l${index}`).join('\n') }))
  const cut = await readDiff(long.runner, undefined, 'big.ts')
  expect(cut.split('\n').length).toBe(401)
  expect(cut.endsWith('l399\n')).toBe(true)

  const none = fake()
  expect(await readDiff(none.runner, undefined, '')).toBe('')
  expect(none.calls).toEqual([])
})

// ── Conflict markers ────────────────────────────────────────────────────────

test('hasConflictMarkers: a line of seven < or >, alone or followed by a space', () => {
  expect(hasConflictMarkers('a\n<<<<<<< HEAD\nb')).toBe(true)
  expect(hasConflictMarkers('a\n>>>>>>> feature\n')).toBe(true)
  expect(hasConflictMarkers('>>>>>>>')).toBe(true)
  expect(hasConflictMarkers('a\n=======\nb')).toBe(false)
  expect(hasConflictMarkers('x <<<<<<< not at the start')).toBe(false)
  expect(hasConflictMarkers('<<<<<<<<< eight')).toBe(false)
})

// ── Commit message ──────────────────────────────────────────────────────────

test('readStaged asks for the staged summary and diff', async () => {
  const { calls, runner } = fake(line => ({ stdout: line.includes('--stat') ? 'stat' : 'diff' }))

  expect(await readStaged(runner)).toEqual({ stat: 'stat', diff: 'diff' })
  expect(calls.map(call => call.args)).toEqual([
    ['diff', '--cached', '--stat'],
    ['diff', '--cached', '--no-color'],
  ])
  expect(calls.every(call => call.timeoutMs === undefined)).toBe(true)
})

test('buildPrompt cuts the diff at 14000 characters and says so', () => {
  expect(buildPrompt('1 file', 'small')).toBe('Resumo:\n1 file\nDiff staged:\nsmall')

  const prompt = buildPrompt('s', 'x'.repeat(15000))
  expect(prompt).toBe(`Resumo:\ns\nDiff staged:\n${'x'.repeat(14000)}\n[diff cortado]`)
})

test('cleanMessage drops code fences and Co-Authored-By lines', () => {
  expect(cleanMessage('```text\nfeat: algo\n\n- um\nCo-Authored-By: X <x@y>\n```')).toBe('feat: algo\n\n- um')
  expect(cleanMessage('  fix: outro  ')).toBe('fix: outro')
  expect(cleanMessage('feat: x\n  co-authored-by: y')).toBe('feat: x')
})

// ── Operations: argv and timeout as in 0.8.0 ────────────────────────────────

const ok = (): ReturnType<typeof fake> => fake()
const change = (path: string, x: string, y: string) => ({ path, x, y, added: 0, removed: 0 })

test('stage, unstage and their all-at-once forms', async () => {
  const g = ok()
  await stage(g.runner, 'a.ts')
  await unstage(g.runner, 'a.ts')
  await stageAll(g.runner)
  await unstageAll(g.runner)

  expect(g.calls).toEqual([
    { args: ['add', '--', 'a.ts'], timeoutMs: undefined },
    { args: ['restore', '--staged', '--', 'a.ts'], timeoutMs: undefined },
    { args: ['add', '-A'], timeoutMs: undefined },
    { args: ['restore', '--staged', '--', '.'], timeoutMs: undefined },
  ])
})

test('commit, fetch, pull and merge', async () => {
  const g = ok()
  await commit(g.runner, 'feat: x')
  await fetchAll(g.runner)
  await pull(g.runner)
  await merge(g.runner, 'feature/x')

  expect(g.calls).toEqual([
    { args: ['commit', '-m', 'feat: x'], timeoutMs: 60000 },
    { args: ['fetch', '--all', '--prune'], timeoutMs: 120000 },
    { args: ['pull', '--no-rebase', '--no-edit'], timeoutMs: 120000 },
    { args: ['merge', '--no-edit', 'feature/x'], timeoutMs: 120000 },
  ])
})

test('push: plain with an upstream, setting it on origin without one', async () => {
  const g = ok()
  await push(g.runner, { hasUpstream: true, branch: 'main' })
  await push(g.runner, { hasUpstream: false, branch: 'feature/x' })

  expect(g.calls).toEqual([
    { args: ['push'], timeoutMs: 120000 },
    { args: ['push', '-u', 'origin', 'feature/x'], timeoutMs: 120000 },
  ])
})

test('proceed takes git’s own message; abort; markResolved', async () => {
  const g = ok()
  await proceed(g.runner, 'merge')
  await proceed(g.runner, 'rebase')
  await abort(g.runner, 'cherry-pick')
  await markResolved(g.runner, 'a.ts')

  expect(g.calls).toEqual([
    { args: ['commit', '--no-edit'], timeoutMs: 120000 },
    { args: ['-c', 'core.editor=true', 'rebase', '--continue'], timeoutMs: 120000 },
    { args: ['cherry-pick', '--abort'], timeoutMs: 60000 },
    { args: ['add', '-A', '--', 'a.ts'], timeoutMs: undefined },
  ])
})

test('keepSide: a side that deleted the file keeps the deletion; otherwise checkout, then add', async () => {
  const deleted = ok()
  const gone = await keepSide(deleted.runner, change('a.ts', 'D', 'U'), 'ours')
  expect(deleted.calls).toEqual([{ args: ['rm', '--quiet', '--', 'a.ts'], timeoutMs: undefined }])
  expect(gone.step).toBe('rm')
  expect(gone.ran.exitCode).toBe(0)

  const kept = ok()
  const done = await keepSide(kept.runner, change('a.ts', 'U', 'U'), 'theirs')
  expect(kept.calls).toEqual([
    { args: ['checkout', '--theirs', '--', 'a.ts'], timeoutMs: undefined },
    { args: ['add', '--', 'a.ts'], timeoutMs: undefined },
  ])
  expect(done.step).toBe('add')

  const failing = fake(line => (line.startsWith('checkout') ? { exitCode: 1, stderr: 'error: path' } : {}))
  const stopped = await keepSide(failing.runner, change('a.ts', 'U', 'U'), 'ours')
  expect(failing.calls.map(call => call.args[0])).toEqual(['checkout'])
  expect(stopped).toEqual({ step: 'checkout', ran: { exitCode: 1, stdout: '', stderr: 'error: path' } })
})

test('addWorktree: refuses a bad name, reuses a branch, or makes a new one beside the main tree', async () => {
  const bad = fake(line => (line.startsWith('check-ref-format') ? { exitCode: 1 } : {}))
  expect(await addWorktree(bad.runner, { main: '/repo', branch: 'a..b' })).toEqual({ kind: 'invalid' })
  expect(bad.calls).toEqual([{ args: ['check-ref-format', '--branch', 'a..b'], timeoutMs: undefined }])

  const existing = ok()
  expect(await addWorktree(existing.runner, { main: '/repo', branch: 'feature/x' })).toEqual({
    kind: 'done',
    target: '/repo-feature-x',
    isNewBranch: false,
  })
  expect(existing.calls).toEqual([
    { args: ['check-ref-format', '--branch', 'feature/x'], timeoutMs: undefined },
    { args: ['show-ref', '--verify', '--quiet', 'refs/heads/feature/x'], timeoutMs: undefined },
    { args: ['worktree', 'add', '/repo-feature-x', 'feature/x'], timeoutMs: 120000 },
  ])

  const fresh = fake(line => (line.startsWith('show-ref') ? { exitCode: 1 } : {}))
  expect(await addWorktree(fresh.runner, { main: '/repo', branch: 'nova' })).toEqual({ kind: 'done', target: '/repo-nova', isNewBranch: true })
  expect(fresh.calls[2]).toEqual({ args: ['worktree', 'add', '-b', 'nova', '/repo-nova'], timeoutMs: 120000 })

  const broken = fake(line => (line.startsWith('worktree') ? { exitCode: 128, stderr: 'fatal: exists' } : {}))
  expect(await addWorktree(broken.runner, { main: '/repo', branch: 'nova' })).toEqual({
    kind: 'failed',
    ran: { exitCode: 128, stdout: '', stderr: 'fatal: exists' },
  })
})

test('removeWorktree never forces', async () => {
  const g = ok()
  await removeWorktree(g.runner, '/repo-x')

  expect(g.calls).toEqual([{ args: ['worktree', 'remove', '/repo-x'], timeoutMs: 60000 }])
})

// ── git-tab-more-features: remotes, tracking, main branch, tags ─────────────

import { defaultRemote, mainBranchOf, parseRemoteNames, parseTags, parseTracking, splitRemoteRef } from '../hooks/git.js'

test('Repositório sem remoto: no remote to choose, so an action has none', () => {
  expect(defaultRemote({ upstreamRemote: '', remoteNames: [] })).toBe('')
  // Several remotes, none of them origin and no upstream: none either.
  expect(defaultRemote({ upstreamRemote: '', remoteNames: ['a', 'b'] })).toBe('')
})

test('defaultRemote: the upstream\'s remote, else origin, else the only one', () => {
  expect(defaultRemote({ upstreamRemote: 'fork', remoteNames: ['origin', 'fork'] })).toBe('fork')
  expect(defaultRemote({ upstreamRemote: '', remoteNames: ['fork', 'origin'] })).toBe('origin')
  expect(defaultRemote({ upstreamRemote: '', remoteNames: ['fork'] })).toBe('fork')
})

test('splitRemoteRef: the longest remote prefix wins; an unknown remote is none', () => {
  expect(splitRemoteRef('origin/feat/x', ['origin'])).toEqual({ remote: 'origin', branch: 'feat/x' })
  expect(splitRemoteRef('team/up/feat/x', ['team', 'team/up'])).toEqual({ remote: 'team/up', branch: 'feat/x' })
  expect(splitRemoteRef('nope/feat/x', ['origin'])).toBeUndefined()
  expect(splitRemoteRef('origin/', ['origin'])).toBeUndefined()
})

test('parseRemoteNames and parseTracking: gone branches and the current upstream', () => {
  expect(parseRemoteNames('origin\nteam/up\n')).toEqual(['origin', 'team/up'])
  const tracked = parseTracking(
    ['main\t\torigin/main\torigin', 'feat/x\t[gone]\torigin/feat/x\torigin', 'feat/y\t[ahead 1]\torigin/feat/y\torigin', 'solta\t\t\t', ''].join('\n'),
    'main',
  )
  expect(tracked).toEqual({ gone: ['feat/x'], upstream: 'origin/main', upstreamRemote: 'origin' })
  expect(parseTracking('', 'main')).toEqual({ gone: [], upstream: '', upstreamRemote: '' })
})

test('mainBranchOf: the remote HEAD, else main, else master; empty without them, never the current one', () => {
  const heads = 'refs/remotes/origin/HEAD\torigin/trunk\nrefs/remotes/origin/trunk\t\n'
  expect(mainBranchOf(heads, 'origin', ['trunk', 'feat/x'], 'feat/y')).toBe('trunk')
  // No local copy: the remote ref itself.
  expect(mainBranchOf(heads, 'origin', ['feat/x'], 'feat/y')).toBe('origin/trunk')
  expect(mainBranchOf('refs/remotes/team/up/HEAD\tteam/up/dev\n', 'team/up', ['dev'], 'x')).toBe('dev')
  expect(mainBranchOf('', 'origin', ['master', 'feat/x'], 'feat/y')).toBe('master')
  expect(mainBranchOf('', 'origin', ['feat/x'], 'main')).toBe('main')
  expect(mainBranchOf('', '', ['feat/x'], 'feat/y')).toBe('')
})

test('parseTags: name and age, 10 at most', () => {
  const lines = Array.from({ length: 12 }, (_, index) => `v1.${index}.0\t${index} days ago`).join('\n')
  expect(parseTags(lines)).toHaveLength(10)
  expect(parseTags('v1.2.0\t2 days ago\n')).toEqual([{ name: 'v1.2.0', age: '2 days ago' }])
})

// ── git-tab-more-features: clone targets ────────────────────────────────────

import { cloneTarget } from '../hooks/git.js'

test('cloneTarget: dono/repo and GitHub URLs by gh, others by git clone --', () => {
  expect(cloneTarget('acme/lib', '/p', true)).toEqual({ kind: 'ok', name: 'lib', dest: '/p/lib', argv: ['gh', 'repo', 'clone', 'acme/lib', '/p/lib'] })
  expect(cloneTarget('https://github.com/acme/lib.git', '/p', true)).toMatchObject({ name: 'lib', argv: ['gh', 'repo', 'clone', 'https://github.com/acme/lib.git', '/p/lib'] })
  // A GitHub URL without gh goes by git.
  expect(cloneTarget('https://github.com/acme/lib', '/p', false)).toMatchObject({ argv: ['git', 'clone', '--', 'https://github.com/acme/lib', '/p/lib'] })
  expect(cloneTarget('git@github.com:acme/lib.git', '/p', true)).toMatchObject({ name: 'lib', argv: ['gh', 'repo', 'clone', 'git@github.com:acme/lib.git', '/p/lib'] })
  expect(cloneTarget('ssh://git@github.com/acme/lib', '/p', true)).toMatchObject({ argv: ['gh', 'repo', 'clone', 'ssh://git@github.com/acme/lib', '/p/lib'] })
  expect(cloneTarget('git@gitlab.com:acme/tools.git', '/p', true)).toMatchObject({ name: 'tools', argv: ['git', 'clone', '--', 'git@gitlab.com:acme/tools.git', '/p/tools'] })
  expect(cloneTarget('https://gitlab.com/acme/tools/', '/p/', true)).toMatchObject({ dest: '/p/tools' })
})

test('Nome curto sem gh', () => {
  expect(cloneTarget('acme/lib', '/p', false)).toEqual({ kind: 'needs-gh' })
})

test('Alvo recusado', () => {
  for (const bad of ['--upload-pack=touch x', 'ext::sh -c x', 'https://example.com/a/..', 'file:///etc', '../outro', '/tmp/repo', '-x/y']) {
    expect(cloneTarget(bad, '/p', true).kind).toBe('refused')
  }
})

// ── git-tab-more-features: merge preview ────────────────────────────────────

import { previewMerge } from '../hooks/git.js'

const answering = (exitCode: number, stdout: string, stderr = ''): Git => async () => ({ exitCode, stdout, stderr })

test('previewMerge: 0 is clean; 1 lists the conflicted files; a usage of an old git is unsupported', async () => {
  expect(await previewMerge(answering(0, 'abc123\n'), 'feat/x')).toEqual({ kind: 'clean', files: [], error: '' })
  expect(await previewMerge(answering(1, 'cc46883\na.ts\nb.ts\n'), 'feat/x')).toEqual({ kind: 'conflicts', files: ['a.ts', 'b.ts'], error: '' })
  expect((await previewMerge(answering(129, '', 'usage: git merge-tree [--write-tree] [<options>] <branch1> <branch2>'), 'feat/x')).kind).toBe('unsupported')
  // The usage in another language, by its exit.
  expect((await previewMerge(answering(129, '', 'uso: git merge-tree …'), 'feat/x')).kind).toBe('unsupported')
  expect(await previewMerge(answering(128, '', 'fatal: feat/y - not something we can merge\nx'), 'feat/y')).toEqual({ kind: 'failed', files: [], error: 'fatal: feat/y - not something we can merge' })
})

// ── git-tab-more-features: the sides of an operation, for the agent ─────────

import { mergeReviewAsk, resolveAllAsk } from '../hooks/agent.js'
import { readSides } from '../hooks/git.js'

/** A git that answers by the joined arguments. */
const gitOf = (answers: Record<string, string>): Git => async args => {
  const out = answers[args.join(' ')]

  return out === undefined ? { exitCode: 128, stdout: '', stderr: 'fatal' } : { exitCode: 0, stdout: out, stderr: '' }
}
const noFile = async () => ''

test('merge sides: both branches and up to 20 commits of each since the base, in the ask', async () => {
  const many = Array.from({ length: 25 }, (_, index) => `f${index} feat ${index}`).join('\n')
  const git: Git = async args => {
    const line = args.join(' ')
    if (line === 'name-rev --name-only --no-undefined MERGE_HEAD') return { exitCode: 0, stdout: 'feat/x\n', stderr: '' }
    if (line === 'merge-base HEAD MERGE_HEAD') return { exitCode: 0, stdout: 'b4se\n', stderr: '' }
    if (line === 'log --oneline -20 b4se..HEAD') return { exitCode: 0, stdout: 'a1 main: login\n', stderr: '' }
    // git cuts at 20 itself (-20): the fake answers as git would.
    if (line === 'log --oneline -20 b4se..MERGE_HEAD') return { exitCode: 0, stdout: many.split('\n').slice(0, 20).join('\n'), stderr: '' }

    return { exitCode: 128, stdout: '', stderr: 'fatal' }
  }
  const sides = await readSides(git, 'merge', 'main', noFile)
  expect(sides).toMatchObject({ op: 'merge', ours: 'main', theirs: 'feat/x', oursCommits: ['a1 main: login'] })
  expect(sides?.op === 'merge' ? sides.theirsCommits.length : 0).toBe(20)

  const ask = resolveAllAsk(sides!, ['a.ts', 'b.ts', 'c.ts'])
  for (const words of ['merge de feat/x em main', '@a.ts @b.ts @c.ts', 'a1 main: login', 'f19 feat 19', 'não faça commit nem continue o merge']) {
    expect(ask).toContain(words)
  }
  expect(ask).not.toContain('f20 feat 20')
})

test('merge sides: MERGE_HEAD with no branch name reads as its short hash', async () => {
  const sides = await readSides(gitOf({ 'rev-parse --short MERGE_HEAD': '9f8e7d6\n' }), 'merge', 'main', noFile)
  expect(sides).toMatchObject({ theirs: '9f8e7d6', oursCommits: [], theirsCommits: [] })
})

test('rebase sides: the target, the branch replayed and the commit now', async () => {
  const files: Record<string, string> = { 'rebase-merge/onto': 'abc123\n', 'rebase-merge/head-name': 'refs/heads/feat/x\n' }
  const git = gitOf({ 'name-rev --name-only --no-undefined abc123': 'main\n', 'log -1 --format=%h %s REBASE_HEAD': 'c4d5e6f feat: exporta\n' })
  const sides = await readSides(git, 'rebase', 'HEAD solto', async path => files[path] ?? '')
  expect(sides).toEqual({ op: 'rebase', onto: 'main', branch: 'feat/x', commit: 'c4d5e6f feat: exporta' })

  const ask = resolveAllAsk(sides!, ['a.ts'])
  for (const words of ['rebase de feat/x sobre main', 'c4d5e6f feat: exporta', '@a.ts', 'os lados se invertem', 'não faça commit nem continue o rebase']) {
    expect(ask).toContain(words)
  }
})

test('cherry-pick and revert sides: the commit and the current branch', async () => {
  const picked = await readSides(gitOf({ 'log -1 --format=%h %s CHERRY_PICK_HEAD': 'c4d5e6f fix: login\n' }), 'cherry-pick', 'main', noFile)
  expect(picked).toEqual({ op: 'cherry-pick', commit: 'c4d5e6f fix: login', branch: 'main' })
  expect(resolveAllAsk(picked!, ['a.ts'])).toContain('cherry-pick de c4d5e6f fix: login em main: @a.ts')
  expect(resolveAllAsk(picked!, ['a.ts'])).toContain('não faça commit nem continue o cherry-pick')

  const reverted = await readSides(gitOf({ 'log -1 --format=%h %s REVERT_HEAD': '1a2b3c4 feat: velho\n' }), 'revert', 'main', noFile)
  expect(resolveAllAsk(reverted!, ['b.ts'])).toContain('revert de 1a2b3c4 feat: velho em main')
  expect(resolveAllAsk(reverted!, ['b.ts'])).toContain('não faça commit nem continue o revert')
})

test('mergeReviewAsk names both sides and both diffs, and no commit', () => {
  const ask = mergeReviewAsk('main', 'feat/x')
  for (const words of ['merge de feat/x em main', 'git diff HEAD', 'git diff MERGE_HEAD', 'Não faça commit']) expect(ask).toContain(words)
})

// ── git-tab-more-features: the merge commit's message ───────────────────────

import { MAX_MERGE_SUBJECTS, MERGE_SYSTEM, buildMergePrompt } from '../hooks/git.js'

test('buildMergePrompt: who comes in, its commits (30 at most), the summary and the change\'s goal', () => {
  const subjects = Array.from({ length: 40 }, (_, index) => `feat: passo ${index}`)
  const prompt = buildMergePrompt({ theirs: 'feat/add-export', ours: 'main', subjects, stat: ' src/export.ts | 40 +\n', spec: { name: 'add-export', goal: 'Exportar o relatório em CSV.' } })

  for (const words of ['Merge de feat/add-export em main', 'Commits que entram (30)', '- feat: passo 29', 'src/export.ts | 40 +', 'Objetivo da change: Exportar o relatório em CSV.']) {
    expect(prompt).toContain(words)
  }
  expect(prompt).not.toContain('passo 30')
  expect(MAX_MERGE_SUBJECTS).toBe(30)
  expect(MERGE_SYSTEM).toContain('É um commit de merge: o resumo diz o que entra.')
  expect(MERGE_SYSTEM).toContain('sem Co-Authored-By')
})

// ── git-tab-more-features: a file's history and blame ───────────────────────

import { MAX_HISTORY_LINES, fileBlame, fileHistory, lookSlug } from '../hooks/git.js'

test('fileHistory: log --follow of 50 with diffs; cut at 5000 lines and said so', async () => {
  const seen: string[] = []
  const long = Array.from({ length: 6000 }, (_, index) => `+linha ${index}`).join('\n')
  const git: Git = async args => {
    seen.push(args.join(' '))
    if (args[0] === 'log' && args[1] === '-1') return { exitCode: 0, stdout: 'a1b2c3d\n', stderr: '' }

    return { exitCode: 0, stdout: long, stderr: '' }
  }
  const got = await fileHistory(git, 'src/a.ts')

  expect(seen.at(-1)).toBe('log --follow -n 50 -p --date=short --format=commit %h  %ad  %an%n    %s -- src/a.ts')
  expect(got.kind).toBe('done')
  const text = got.kind === 'done' ? got.text : ''
  expect(text.split('\n')).toHaveLength(MAX_HISTORY_LINES + 2)
  expect(text).toContain('[cortado em 5000 linhas]')
  expect(text).not.toContain('+linha 5000')
})

test('Arquivo sem commit', async () => {
  const none: Git = async () => ({ exitCode: 0, stdout: '', stderr: '' })
  expect(await fileHistory(none, 'novo.ts')).toEqual({ kind: 'no-commits' })
  expect(await fileBlame(none, 'novo.ts')).toEqual({ kind: 'no-commits' })
})

test('fileBlame and the session file names', async () => {
  const git: Git = async args => ({ exitCode: 0, stdout: args[0] === 'blame' ? 'a1b2c3d (ana 2026-12-01 1) x\n' : 'a1b2c3d\n', stderr: '' })
  expect(await fileBlame(git, 'src/a.ts')).toEqual({ kind: 'done', text: 'a1b2c3d (ana 2026-12-01 1) x\n' })
  expect(lookSlug('src/deep/a.ts')).toBe('src__deep__a.ts')
})
