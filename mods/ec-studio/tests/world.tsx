import { mock } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'

// tests/world.tsx: the engine stand-in the pane's tests share: a world of
// git answers, files and prompts, and the helpers that mount the pane on it.

export type On = Parameters<TestBody>[1]
export type Engine = Parameters<TestBody>[0]
export type Found = { key: string | undefined; text: string; props: Record<string, unknown> }
export type Mounted = { findAll: (query: { type: string }) => Promise<readonly Found[]> }

/** The argv without the pane's --literal-pathspecs right after git (change git-literal-pathspecs). */
export const withoutLiteral = (argv: readonly string[]): string[] =>
  argv[0] === 'git' && argv[1] === '--literal-pathspecs' ? [argv[0], ...argv.slice(2)] : [...argv]

export const RUNTIME = '/run/user/1000'
export const MODE_FILE = `${RUNTIME}/claude-mods/sess-1/ec-studio.mode`

export const pane = (isFocused: boolean, bodyColumns = 46) =>
  ({
    plugin: 'ec-studio',
    component: 'Pane',
    requestId: 'ec-studio',
    surface: 'terminal',
    props: {
      title: 'ec-studio',
      isFocused,
      bodyColumns,
      placement: 'dock',
      scroll: { offset: 0, bodyRows: 40 },
      view: {},
    },
  }) as const

export const STATUS_LINE = {
  plugin: 'ec-studio',
  component: 'StatusLine',
  requestId: 'status',
  surface: 'terminal',
  props: { text: null, isManaged: false, isWorking: false, maxRows: 2, columns: 120 },
} as const

export type World = {
  status: string
  trees: string
  isMerging: boolean
  top: 'repo' | 'not-repo' | 'missing'
  entries: { name: string; kind: string; size?: number }[]
  /** File texts by absolute path, for the Files preview. */
  files: Map<string, string>
  /** What prompt.fill and prompt.submit were asked. */
  filled: { text: string; mode?: string }[]
  submitted: string[]
  /** The prompt takes no text now: prompt.fill answers isFilled false. */
  isPromptBusy: boolean
  /** The children process.spawn started; each runs until `release()`. */
  spawned: string[][]
  release: () => void
  /** No herdr around: HERDR_PANE_ID unset. */
  isOutsideHerdr?: boolean
  /** hx is not installed. */
  isHelixMissing?: boolean
  closes: number
  /** What `git status --porcelain` says in the other worktrees. */
  treeStatus?: string
  /** The mark of the operation that stopped (rebase-merge, …), besides isMerging's MERGE_HEAD. */
  operationMark?: string
  /** The prompts model.complete was asked. */
  asked: string[]
  /** A command that does not end: the message it rejects with (`timed out…`, `spawn … ENOENT`), or undefined. */
  fail?: (line: string) => string | undefined
  /** A command held until the promise settles (a slow read), or undefined to answer now. */
  hold?: (line: string) => Promise<void> | undefined
  /** Answers by the argv, ahead of `answer` (a CLI's recorded runs): undefined goes on. */
  answerRan?: (argv: readonly string[]) => { exitCode: number; stdout: string; stderr: string } | undefined
  /** Environment variables beyond the ones the world sets (HOME, …). */
  env?: Record<string, string>
  /** Answers git ahead of the table below: undefined goes on to it. */
  answer?: (line: string) => string | readonly [string, number] | undefined
  /** Every path fs.read was asked for. */
  reads: string[]
  ran: string[][]
  /** The argv as the pane ran them, --literal-pathspecs and all. */
  rawRan: string[][]
  writes: Map<string, string>
  toasts: string[]
  opened: { focus?: boolean }[]
  isFocused: boolean
  clock: ReturnType<typeof mock.clock>
  /** A stale project.json left by project-glance, or undefined for none. */
  project?: string
  /** The last commits as the collector's `git log -3` prints them. */
  log: string
  /** Every command.register the mod made. */
  commands: string[]
  /** session.cwd fails, so nothing of the project can be read. */
  isCwdBroken?: boolean
}

export const world = (on: On): World => {
  const w: World = {
    status: ['## main...origin/main', ' M src/app.ts', 'A  novo.md', ''].join('\0'),
    trees: 'worktree /repo\nHEAD abc\nbranch refs/heads/main\n',
    isMerging: false,
    top: 'repo',
    entries: [
      { name: 'src', kind: 'dir' },
      { name: 'app.ts', kind: 'file' },
      { name: 'novo.md', kind: 'file' },
      { name: 'notes.md', kind: 'file' },
    ],
    files: new Map(),
    reads: [],
    filled: [],
    submitted: [],
    isPromptBusy: false,
    spawned: [],
    release: () => undefined,
    closes: 0,
    asked: [],
    ran: [],
    rawRan: [],
    writes: new Map(),
    toasts: [],
    opened: [],
    isFocused: false,
    clock: undefined as never,
    log: '96206aa\t1800000000\tfeat: glance\n',
    commands: [],
  }

  on('command.register', (_, e) => {
    const name = String((e as { name: string }).name)
    w.commands.push(name)

    return { value: { command: name } }
  })
  on('ui.open', (_, e) => {
    w.opened.push(e as { focus?: boolean })
    if ((e as { focus?: boolean }).focus === true) w.isFocused = true

    return { value: { isPlaced: true } }
  })
  on('ui.close', () => {
    w.closes++
    w.isFocused = false

    return { value: {} as never }
  })
  on('model.complete', (_, e) => {
    w.asked.push(String((e as { prompt: string }).prompt))

    return { value: { isAnswered: true, text: 'feat(export): exporta o relatório em csv\n\nCo-Authored-By: x' } } as never
  })
  on('prompt.fill', (_, e) => {
    if (w.isPromptBusy) return { isFilled: false } as never
    w.filled.push(e as { text: string; mode?: string })

    return { isFilled: true } as never
  })
  on('prompt.submit', (_, e) => {
    w.submitted.push(String((e as { text: string }).text))

    return { value: {} } as never
  })
  // A stand-in stream: the child runs until the test lets it go.
  on('process.spawn', async function* (_, e) {
    w.spawned.push([...(e as { argv: readonly string[] }).argv])
    await new Promise<void>(resolve => {
      w.release = resolve
    })
    yield* []

    return { value: { code: 0, signal: null } } as never
  })
  on('ui.panes', () => ({
    value: [{ id: 'ec-studio', title: 'ec-studio', isShown: true, isFocused: w.isFocused, isPlaced: true }] as never,
  }))
  on('ui.toast', (_, e) => {
    w.toasts.push(String((e as { text?: string }).text ?? e))

    return { value: undefined as never }
  })
  on('theme.set', () => ({ value: { isDrawn: false, reason: 'no-surface' } as never }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.cwd', () => {
    if (w.isCwdBroken === true) throw new Error('no cwd')

    return { value: '/repo' }
  })
  on('session.id', () => ({ value: 'sess-1' }))
  on('env.get', (_, e) => {
    const name = (e as { name?: string }).name

    if (name !== undefined && w.env?.[name] !== undefined) return { value: w.env[name] as never }

    return { value: (name === 'XDG_RUNTIME_DIR' ? RUNTIME : name === 'HERDR_PANE_ID' && w.isOutsideHerdr !== true ? 'w1:p1' : undefined) as never }
  })
  w.clock = mock.clock(on, { now: 1_800_000_000_000 })
  on('fs.read', (_, e) => {
    w.reads.push(String((e as { path: string }).path))
    const asked = w.files.get(String((e as { path: string }).path))
    if (asked !== undefined) return { value: asked as never }
    if (String((e as { path: string }).path).endsWith('/project.json')) {
      if (w.project === undefined) throw new Error('ENOENT')

      return { value: w.project as never }
    }

    return { value: '{"name":"ec-studio","version":"9.8.7"}' as never }
  })
  on('fs.exists', (_, e) => ({
    value: ((w.isMerging && String((e as { path: string }).path).endsWith('MERGE_HEAD')) ||
      (w.operationMark !== undefined && String((e as { path: string }).path).endsWith(w.operationMark)) ||
      w.files.has(String((e as { path: string }).path))) as never,
  }))
  on('fs.list', () => ({ value: w.entries.map(one => ({ size: 0, ...one })) as never }))
  on('fs.write', (_, e) => {
    const { path, text } = e as unknown as { path: string; text: string }
    w.writes.set(path, text)

    return { value: undefined as never }
  })
  on('process.run', async (_, e) => {
    const raw = [...(e as { argv: readonly string[] }).argv]
    w.rawRan.push(raw)
    // The pane's git always carries --literal-pathspecs (change git-literal-pathspecs);
    // the answers and the argv the tests compare are the ones without it.
    const argv = withoutLiteral(raw)
    w.ran.push(argv)
    const line = argv.join(' ')
    await w.hold?.(line)

    if (argv[0] === 'hx' && w.isHelixMissing === true) throw new Error('spawn hx ENOENT')
    // A hook's deny rejects the caller, as a command out of time or not started does.
    const failed = w.fail?.(line)
    if (failed !== undefined) return { deny: failed } as never
    if (argv.includes('--untracked-files=normal')) return { value: { exitCode: 0, stdout: w.treeStatus ?? '', stderr: '' } as never }
    if (line.includes('--show-toplevel')) {
      if (w.top === 'missing') throw new Error('spawn git ENOENT')
      if (w.top === 'not-repo') {
        return { value: { exitCode: 128, stdout: '', stderr: 'fatal: not a git repository' } as never }
      }
    }
    const byArgv = w.answerRan?.(argv)
    if (byArgv !== undefined) return { value: byArgv as never }
    const own = w.answer?.(line)
    if (own !== undefined) {
      const [stdout, exitCode] = typeof own === 'string' ? [own, line.includes('--no-index') ? 1 : 0] : own

      return { value: { exitCode, stdout, stderr: exitCode === 0 ? '' : stdout } as never }
    }
    const stdout = line.includes('--porcelain=v2')
      ? ['# branch.oid abc', '# branch.head main', '# branch.upstream origin/main', '# branch.ab +2 -0',
          '1 M. N... 100644 100644 100644 a b src/app.ts'].join('\n')
      : line.startsWith('git log -3')
        ? w.log
        : line.includes('ls-files')
          ? '9000 src/app.ts\n1000 src/style.css\n'
          : line.includes('remote get-url')
            ? 'git@github.com:acme/acme.git\n'
            : line.includes('--git-path')
      ? ['MERGE_HEAD', 'rebase-merge', 'rebase-apply', 'CHERRY_PICK_HEAD', 'REVERT_HEAD'].map(mark => `.git/${mark}`).join('\n')
      : line.includes('rev-parse')
        ? '/repo\n'
        : line.includes('for-each-ref')
          ? 'refs/heads/main\tmain\nrefs/heads/feature/x\tfeature/x\n'
          : line.includes('status')
            ? w.status
            : line.includes('worktree list')
              ? w.trees
              : line.includes('pane split')
                ? '{"result":{"pane":{"pane_id":"w1:p9"}}}'
                : ''

    return { value: { exitCode: line.includes('pane get') ? 1 : 0, stdout, stderr: '' } as never }
  })

  return w
}

export const start = async ($: Engine, w: World, isFocused: boolean, bodyColumns = 46) => {
  w.isFocused = isFocused
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  // session.start seats the pane anew (a close, then an open): the focus asked stays.
  w.isFocused = isFocused
  const first = await $.ui.mount(pane(isFocused, bodyColumns))
  await first.press({ key: 'refresh' })
  // A drawing mounted while session.start's own refresh lands can keep the
  // older tree: draw again once the data is in.
  await first.unmount()

  return $.ui.mount(pane(isFocused, bodyColumns))
}

export const legend = async (ui: Mounted) =>
  (await ui.findAll({ type: 'Button' }))
    .map(one => one.key ?? '')
    .filter(key => key.startsWith('key-') && key !== 'key-enter')
    .map(key => key.slice(4))

export const marked = async (ui: Mounted) =>
  (await ui.findAll({ type: 'Button' })).filter(one => one.text.startsWith('❯')).map(one => one.key)

export const gitTabOf = async ($: Engine, w: World) => {
  const ui = await start($, w, true)
  await ui.press({ key: 'tab-git' })

  return ui
}
