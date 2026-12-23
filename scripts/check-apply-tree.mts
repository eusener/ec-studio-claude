// Checks `executar em worktree` (change run-change-in-worktree) on a real,
// temporary git repository, with the real cp, mv and diff: the new branch
// leaves from the current HEAD, the change's folder arrives as it is on disk,
// and the branch and the files of the current folder stay as they were. The
// plugin test loader runs no process, so this runs under node:
//   node scripts/check-apply-tree.mts
// claude, openspec and the terminal are stood in for: no session opens.
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// The hooks import one another as .js, on disk .ts; the engine's atoms are plain cells here.
const ENGINE = `data:text/javascript,${encodeURIComponent(
  'export const atom = (_, value) => ({ value }); export const read = async (_, one) => one.value; export const update = async (_, one, next) => (one.value = next(one.value))',
)}`
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'claude-code') return { url: ENGINE, format: 'module', shortCircuit: true }
    try {
      return next(specifier, context)
    } catch (error) {
      if (specifier.startsWith('.') && specifier.endsWith('.js')) return next(`${specifier.slice(0, -3)}.ts`, context)
      throw error
    }
  },
})
const { applyInTree, lookTree } = (await import('../mods/ec-studio/hooks/spec/worktree.ts')) as typeof import('../mods/ec-studio/hooks/spec/worktree.ts')

const dir = realpathSync(mkdtempSync(join(tmpdir(), 'ec-apply-tree-')))
const repo = join(dir, 'app')
const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t', LC_ALL: 'C' }
const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] }).toString()
const problems: string[] = []
const check = (what: string, isRight: boolean) => {
  if (!isRight) problems.push(what)
}

const toasts: string[] = []
const sessions: { cwd: string; argv: readonly string[] }[] = []
let isCopyBroken = false
const engine = (cwd: string) =>
  ({
    session: { cwd: async () => cwd },
    clock: { now: async () => Date.now() },
    env: { get: async () => undefined },
    ui: { toast: (text: string) => toasts.push(text), log: () => undefined, panes: async () => [] },
    fs: { exists: async (path: string) => existsSync(path), list: async () => [], read: async (path: string) => readFileSync(path, 'utf8') },
    process: {
      run: async (argv: readonly string[], init: { cwd?: string }) => {
        const [command = '', ...args] = argv
        const at = init.cwd ?? cwd
        const say = (exitCode: number, stderr = '') => ({ exitCode, stdout: '', stderr })

        if (command === 'openspec') return say(existsSync(join(at, 'openspec/changes', args[2] ?? '')) ? 0 : 1)
        if (command === 'sh') sessions.push({ cwd: at, argv })
        if (command === 'cp' && isCopyBroken) {
          mkdirSync(args[2] ?? '')

          return say(1, 'cp: disco cheio')
        }
        if (!['git', 'cp', 'mv', 'rm', 'mkdir', 'touch', 'diff'].includes(command)) return say(0)
        const ran = spawnSync(command, args, { cwd: at, env })
        if (ran.error !== undefined) throw ran.error

        return { exitCode: ran.status ?? -1, stdout: ran.stdout.toString(), stderr: ran.stderr.toString() }
      },
    },
  }) as unknown as Parameters<typeof lookTree>[0]

const changeOf = (root: string, name: string) => join(root, 'openspec/changes', name)
const write = (root: string, name: string, files: Record<string, string>) => {
  mkdirSync(join(changeOf(root, name), 'specs/cap'), { recursive: true })
  for (const [file, text] of Object.entries(files)) writeFileSync(join(changeOf(root, name), file), text)
}
const press = async (root: string, name: string) => {
  const $ = engine(root)
  const ask = { change: { name, root: changeOf(root, name) }, root, isRepo: true, specRoot: root }
  const found = await lookTree($, ask)
  if (found !== undefined) await applyInTree($, ask, found)

  return found
}
const same = (a: string, b: string) => spawnSync('diff', ['-rq', a, b]).status === 0
const last = () => toasts[toasts.length - 1] ?? ''

try {
  mkdirSync(repo)
  git(repo, 'init', '-q', '-b', 'main')
  writeFileSync(join(repo, 'a.ts'), 'a\n')
  write(repo, 'edited', { 'design.md': 'commit\n', 'old.md': 'velho\n' })
  git(repo, 'add', '.')
  git(repo, 'commit', '-qm', 'base')
  git(repo, 'switch', '-qc', 'develop')
  writeFileSync(join(repo, 'b.ts'), 'b\n')
  git(repo, 'add', '.')
  git(repo, 'commit', '-qm', 'develop')
  // Work in progress, for the flow to leave as it is.
  writeFileSync(join(repo, 'a.ts'), 'local\n')
  write(repo, 'add-export', { 'proposal.md': 'nunca commitada\n', 'specs/cap/spec.md': 'spec\n', 'tasks.md': '- [ ] 1\n' })
  write(repo, 'edited', { 'design.md': 'edição local\n' })
  rmSync(join(changeOf(repo, 'edited'), 'old.md'))
  const lookAt = () => [git(repo, 'status', '--porcelain', '-b', '-uall'), git(repo, 'diff'), git(repo, 'rev-parse', 'HEAD')].join('\n--\n')
  const before = lookAt()

  // Never committed: copied whole, on a branch that leaves from develop, with no commit.
  await press(repo, 'add-export')
  const tree = `${repo}-feat-add-export`
  check(`base: ${last()}`, git(repo, 'rev-parse', 'feat/add-export') === git(repo, 'rev-parse', 'develop'))
  check('the never committed change was not copied whole', same(changeOf(repo, 'add-export'), changeOf(tree, 'add-export')))
  check(`the session is not in the worktree: ${JSON.stringify(sessions)}`, sessions.length === 1 && sessions[0]?.cwd === tree)
  check(`the path is not told short: ${last()}`, last().includes('sessão pedida em ../app-feat-add-export: artefatos copiados'))
  check('the worktree is not on the branch of the change', git(tree, 'branch', '--show-current') === 'feat/add-export\n')

  // Committed, then edited here: the edit and the removal go.
  await press(repo, 'edited')
  const edited = `${repo}-feat-edited`
  check('the local edit and removal did not go', same(changeOf(repo, 'edited'), changeOf(edited, 'edited')))

  // Progress over there is kept.
  writeFileSync(join(changeOf(tree, 'add-export'), 'tasks.md'), '- [x] 1\n')
  const again = await press(repo, 'add-export')
  check('the progress was lost', readFileSync(join(changeOf(tree, 'add-export'), 'tasks.md'), 'utf8') === '- [x] 1\n')
  check(`the difference was not told: ${again?.artifacts}`, again?.artifacts.includes('diferem') === true)

  // A copy cut short, then w again: complete, and what was there set aside.
  write(repo, 'broken', { 'proposal.md': 'x\n' })
  const withBroken = lookAt()
  const opened = sessions.length
  isCopyBroken = true
  await press(repo, 'broken')
  check(`the failed copy opened a session: ${last()}`, sessions.length === opened && toasts.some(one => one.includes('disco cheio')) && last().includes('a worktree está em ../app-feat-broken'))
  isCopyBroken = false
  await press(repo, 'broken')
  check('the copy was not made again', same(changeOf(repo, 'broken'), changeOf(`${repo}-feat-broken`, 'broken')))
  check(`the folder set aside was not told: ${last()}`, last().includes('guardada em ../app/.git/ec-studio/anterior-broken-'))
  const kept = readdirSync(join(repo, '.git/ec-studio'))
  check(`left in .git/ec-studio: ${kept.join(' ')}`, kept.length === 1 && kept[0]?.startsWith('anterior-broken-') === true)
  check('the current folder changed after the broken copy', withBroken === lookAt())
  rmSync(changeOf(repo, 'broken'), { recursive: true })

  // git refuses a folder that is no worktree: no branch, no marker.
  write(repo, 'taken', { 'proposal.md': 'x\n' })
  mkdirSync(`${repo}-feat-taken`)
  writeFileSync(join(`${repo}-feat-taken`, 'x'), '')
  await press(repo, 'taken')
  check(`the refusal was not told: ${last()}`, last().includes('already exists'))
  check('the refused worktree left its branch', git(repo, 'branch', '--list', 'feat/taken') === '')
  check('the marker stayed', !existsSync(join(repo, '.git/ec-studio/preparo-taken')))
  rmSync(changeOf(repo, 'taken'), { recursive: true })

  // From a second worktree: beside the main one, with the folder of the second.
  write(tree, 'second', { 'proposal.md': 'daqui\n' })
  await press(tree, 'second')
  check(`from a second worktree: ${last()}`, same(changeOf(tree, 'second'), changeOf(`${repo}-feat-second`, 'second')))

  // The change's branch open here.
  const count = sessions.length
  await press(tree, 'add-export')
  check(`the branch open here was not refused: ${last()}`, sessions.length === count && last().includes('desta sessão'))

  check(`the current folder changed:\n${before}\n== after ==\n${lookAt()}`, before === lookAt())
} finally {
  rmSync(dir, { recursive: true, force: true })
}

if (problems.length > 0) {
  console.error(problems.join('\n'))
  process.exit(1)
}
console.log('executar em worktree: base, cópia, progresso, cópia interrompida e recusas certos; a pasta atual não muda')
