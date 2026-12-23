export type Tab = 'files' | 'diff' | 'git' | 'spec' | 'project' | 'tests'

/** The Specs tab's sub-tabs, in order. */
export type SubTab = 'changes' | 'detail' | 'docs' | 'deps' | 'issues'

/** The Projeto tab's sub-tabs, in order. */
export type ProjectSubTab = 'summary' | 'manual'

/** The Testes tab's sub-tabs, in order: Execução, Cobertura, Lentos, Specs. */
export type TestsSubTab = 'run' | 'coverage' | 'slow' | 'specs'

/** The Git tab's sub-tabs, in order: Status (the tab of before), CI (change provider-ci) and Segurança (change security-alerts). */
export type GitSubTab = 'status' | 'ci' | 'security'

/** One changed path, as `git status` tells it: `x` the index, `y` the tree. */
export type Change = {
  path: string
  x: string
  y: string
  added: number
  removed: number
}

export type Worktree = {
  path: string
  branch: string
  isCurrent: boolean
  isMain: boolean
  /** It holds changes not committed (git status says so); unknown reads as clean. */
  isDirty?: boolean
}

/** One stash entry: `stash@{0}` and what it says. */
export type StashEntry = { ref: string; message: string }

/** One commit of the branch: short hash, relative age, subject. */
export type CommitEntry = { hash: string; age: string; subject: string }

/** One tag, the newest first: its name and relative age. */
export type TagEntry = { name: string; age: string }

/** A branch the cleanup lists, and why: merged into the main branch, its upstream gone, or both. */
export type CleanupEntry = { branch: string; reason: 'mesclada' | '[gone]' | 'mesclada · [gone]' }

/** What the merge of a branch would leave, foreseen without touching the tree (merge-tree). */
export type MergePreview = {
  branch: string
  /** The HEAD it was foreseen against: another HEAD makes it stale. */
  head: string
  kind: '' | 'running' | 'clean' | 'conflicts' | 'unsupported' | 'failed'
  files: string[]
  /** The first line of what failed (`failed`). */
  error: string
}

export type Entry = { name: string; isDir: boolean; size: number }

/** The Files tab's preview of one file: its text, or why only a notice shows. */
export type Preview = {
  /** Relative to the root; '' for none. */
  path: string
  kind: 'none' | 'text' | 'binary' | 'large' | 'missing'
  size: number
  text: string
}

/** What the person chose in the pane. */
export type View = {
  tab: Tab
  /** The Specs tab's sub-tab, kept while other tabs show. */
  subtab: SubTab
  /** The Projeto tab's sub-tab, kept apart from the Specs one. */
  projectSubtab: ProjectSubTab
  /** The Testes tab's sub-tab (change testing-tab). */
  testsSubtab: TestsSubTab
  /** The Git tab's sub-tab (change provider-ci): Status the first time in a session. */
  gitSubtab: GitSubTab
  /** The test file open in the Execução sub-tab (its tests listed); '' for none. */
  testsFile: string
  /** The spec or change open in the Specs sub-tab (its scenarios with no test listed), as `spec:<name>` or `change:<name>`; '' for none. */
  testsSpec: string
  /** The Manual sub-tab's field that shows: a new module's name or a change for a benchmark. */
  manualField: '' | 'module' | 'bench'
  /** What the Manual field says is wrong with the text sent (`change não encontrada`); '' for nothing. */
  manualFieldError: string
  /** The change the Specs cursor last chose; '' for the first. */
  specSelected: string
  /** The planning file open in Docs, relative to the change; '' for the list. */
  specFile: string
  /** A quick edit of `specFile` is under way. */
  editing: boolean
  /** The hash of the file on disk when the quick edit began. */
  editBase: string
  /** The last save was refused: the file changed on disk meanwhile. */
  editConflict: boolean
  /** The text the edit field shows: the file's at the start, the typed one after a refusal. */
  draft: string
  /** Per change, the files edited from the pane and not yet reconciled. */
  reconcile: Record<string, string[]>
  /** The comment typed for an issue, kept until it is published. */
  issueComment: string
  /** The issue `issueComment` is for; 0 for none. */
  issueCommentFor: number
  /** The new issue's text (first line the title), kept until it is published or emptied. */
  issueDraft: string
  /** Where `issueDraft` came from: `repo` (the Issues sub-tab) or a change's name; '' for none. */
  issueDraftFor: string
  /** What the Issues sub-tab lists: its issues, or the manual's problems (change manual-problems-to-issues). */
  issuesView: 'issues' | 'manual'
  /** The problem the manual's list had the cursor on (`prob:<id>`); '' for the first. */
  problemCursor: string
  /** An issue made from a change whose number INTENT.md does not have yet (`number` 0: gh did not say it); `change` '' for none. */
  issueTodo: { change: string; number: number }
  /** The folder the files tab shows, relative to the root; '' is the root. */
  dir: string
  /** The file the Files tab previews (in the dock, in place of the list); '' shows the list. */
  previewPath: string
  /** The file whose diff is open; '' shows the list. */
  diffPath: string
  /** The Git tab's field that shows: a new branch, the current one's new name, its upstream, a clone or a tag. */
  naming: '' | 'branch' | 'rename' | 'upstream' | 'clone' | 'tag'
  /** The branch whose merge and rebase choices show under its row (v); '' for none. */
  mergeMenu: string
  /** The menu of one row, open under it: `log:<hash>`, `file:<path>` or `cherry:<branch>`; '' for none. */
  rowMenu: string
  /** The cleanup list (limpar mescladas) is open. */
  cleanup: boolean
  /** The branches the cleanup lists, read again at every refresh while it is open. */
  cleanupList: CleanupEntry[]
  /** The foreseen merge of the branch whose menu is open. */
  mergePreview: MergePreview
  /** The commits of another branch the current one lacks (cherry-pick), newest first. */
  cherryList: CommitEntry[]
  /** Where the last clone went; '' for none. */
  cloned: string
  /** `merge` when the message field was written or generated while a merge waited. */
  messageOp: '' | 'merge'
  /** The commit message as last generated or submitted. */
  message: string
  /** What is running now, as a line to show; '' when idle. */
  busy: string
  /** The worktree whose removal waits for a second press; '' for none. */
  armed: string
  /** The key of the row the keyboard cursor is on; '' for none. */
  cursor: string
  /** The help (`0`) shows in place of the tab's body. */
  help: boolean
  /** Files (this folder) and Diffs show only names holding this, case ignored. */
  filter: string
  /** The filter's field is open. */
  isFiltering: boolean
}

// ── The Specs tab (ported from ec-spec) ─────────────────────────────────────

export type ArtifactStatus = 'done' | 'ready' | 'blocked' | 'skipped' | (string & {})

/** One artifact of a change's schema, as `openspec status --json` tells it. */
export type Artifact = { id: string; status: ArtifactStatus; requires: string[] }

/** One line of tasks.md: a heading (`## 1. ...`) or a checkbox. */
export type Task = { text: string; isHeading: boolean; isDone: boolean }

/** What REVIEW.md says: the goldfish's questions, answered or still open. */
export type Review = { exists: boolean; open: number; answered: number; openQuestions: string[] }

/** An active OpenSpec change. */
export type SpecChange = {
  name: string
  completedTasks: number
  totalTasks: number
  lastModified: string
  status: string
  schema: string
  root: string
  isPlanningComplete: boolean
  artifacts: Artifact[]
  /** The capabilities its delta specs touch (`specs/<cap>/spec.md`). */
  capabilities: string[]
  hasIntent: boolean
  /** The objective line of INTENT.md, or its title. */
  intent: string
  /** Changes INTENT.md's `depends_on` names. */
  dependsOn: string[]
  /** GitHub issues INTENT.md's `issues` names. */
  issues: number[]
  /** What `issues` held that is not a positive whole number, as written. */
  badIssues: string[]
  /** Security alerts INTENT.md's `alerts` names, as `<kind>#<n>` (change security-alerts). */
  alerts: string[]
  /** What `alerts` held that is not `<kind>#<n>`, as written. */
  badAlerts: string[]
  review: Review
  tasks: Task[]
  /** The planning files that exist, relative to `root`, in the flow's order. */
  files: string[]
}

/** An archived change: its folder name (dated) and the issues and security alerts its INTENT.md named. */
export type ArchivedChange = { folder: string; name: string; date: string; issues: number[]; alerts: string[] }

/** What openspec said at the last refresh. */
export type SpecProject = {
  isProject: boolean
  root: string
  changes: SpecChange[]
  /** Archived changes, dated folder and plain name. */
  archived: ArchivedChange[]
  /** What failed, as the command said it (first line); '' when nothing did. */
  error: string
  /** Why `openspec list` gave no answer: the CLI is missing, or it failed. */
  errorKind: '' | 'missing' | 'failed'
}

/** The change the session last touched, from the tool calls it made. */
export type Activity = { change: string; what: string; at: number }

/** The planning file open in the Docs sub-tab, as last read from disk. */
export type Doc = { change: string; file: string; text: string; hash: string }

// ── The Issues sub-tab (the repository's provider, through its CLI) ─────────

/** The provider of the issues (change git-providers): Forgejo counts as Gitea. */
export type ForgeKind = 'github' | 'gitlab' | 'gitea'

/**
 * The provider the issues come from and how its CLI is pointed at it: `repo`
 * is `<owner>/<repo>` (`<group>/<subgroup>/<project>` on GitLab); `login` is
 * the `tea` login whose host is the remote's ('' elsewhere).
 */
/** `scheme`: the web's, as the remote's URL says it (absent in a state stored before it: https). */
export type Forge = { kind: ForgeKind; host: string; remote: string; repo: string; login: string; scheme?: 'http' | 'https' }

/** An open issue, as `gh issue list` gives it. */
export type Issue = { number: number; title: string; labels: string[]; updatedAt: string; url: string }

/** A linked issue read on its own (`gh issue view`): closed, past the first 100, or gone. */
export type LinkedIssue = { number: number; title: string; state: 'open' | 'closed' | 'missing'; url: string }

/** Why the issues could not be read, or '' when they were (spec github-issues). */
export type IssuesFailure = '' | 'no-cli' | 'no-login' | 'no-repo' | 'unknown-host' | 'disabled' | 'failed'

/** What the provider's CLI said at the last read of the issues. */
export type IssuesState = {
  /** The provider of the last read; null before one, or with no remote. */
  forge: Forge | null
  /** The repository's remotes, for `m`. */
  remotes: string[]
  /** The remote chosen earlier that no longer exists ('' for none). */
  goneRemote: string
  /** The host whose type is asked (`unknown-host`, or `p`); '' for none. */
  askHost: string
  /** What the sub-tab asks now: the host's type, a remote, or nothing. */
  ask: '' | 'type' | 'remote'
  /** Read at least once this session. */
  isRead: boolean
  /** A read runs now: the list on show is the one before it. */
  isLoading: boolean
  failure: IssuesFailure
  /** The first line of what failed (`failed`), or the remote's URL (`no-repo`). */
  error: string
  /** `<owner>/<repo>` as the provider resolves it (on GitHub, set-default, else the remote). */
  repo: string
  repoUrl: string
  /** Open issues, the most recently updated first, 100 at most. */
  issues: Issue[]
  /** There are more than 100 open issues. */
  hasMore: boolean
  /** Linked issues outside the list, by number. */
  linked: Record<string, LinkedIssue>
  /** The first line of a failed close, by issue number. */
  closeErrors: Record<string, string>
}

// ── The CI sub-tab of the Git tab (change provider-ci) ──────────────────────

/** A run's or a job's state, in the list's order: failed first, passed last. */
export type CiStatus = 'failed' | 'running' | 'queued' | 'cancelled' | 'skipped' | 'passed'

/**
 * One run of a workflow (a pipeline on GitLab): `id` as the provider names it
 * (on Forgejo, the run's number); `earlier` the runs of the same workflow on
 * the same commit before this one (`+n`).
 */
export type CiRun = {
  id: string
  workflow: string
  /** The workflow's file, as the provider says it ('' when it does not). */
  path: string
  status: CiStatus
  event: string
  branch: string
  sha: string
  actor: string
  createdAt: string
  startedAt: string
  /** When it ended, or its last update while it runs. */
  updatedAt: string
  url: string
  attempt: number
  earlier: number
}

export type CiJob = { id: string; name: string; status: CiStatus; startedAt: string; completedAt: string; url: string }

/** A workflow: `id` is what the CLI takes (a file name, or a number on GitHub). */
export type CiWorkflow = { id: string; name: string; path: string; isEnabled: boolean }

/** One input of a manual dispatch, as the workflow's file declares it (design D3b). */
export type DispatchInput = {
  name: string
  description: string
  type: 'string' | 'choice' | 'boolean' | 'number' | 'environment'
  default: string
  options: string[]
  required: boolean
}

export type CiArtifact = { id: string; name: string; size: number; isExpired: boolean }

export type CiCacheEntry = { id: string; key: string; size: number; lastUsed: string }

/** A run followed until it ends (spec "Acompanhar um run"): its provider and repository go with it. */
export type CiWatched = { id: string; workflow: string; forge: Forge; sha: string; since: number; errors: number }

/** Why the CI could not be read, or '' when it was. */
export type CiFailure = '' | 'no-cli' | 'no-login' | 'no-repo' | 'unknown-host' | 'no-ci' | 'no-api' | 'no-upstream' | 'no-commits' | 'failed'

/** What a key of the CI sub-tab shows below the list: one view at a time. */
/** The CI's operations a key stands for: what one provider lacks is told on the key (spec "CI nos provedores"). */
export type CiOp = 'log' | 'rerun' | 'cancel' | 'dispatch' | 'history' | 'artifacts' | 'workflow' | 'cache'

export type CiView = 'list' | 'detail' | 'log' | 'history' | 'dispatch' | 'workflows' | 'artifacts' | 'cache'

/** The CI sub-tab's state (the `ci` atom, shape `ci-1`). */
export type CiState = {
  forge: Forge | null
  /** The commit read (spec "Commit lido"); '' before a read. */
  sha: string
  /** The commits of HEAD not in the upstream (the commit read is then the merge base). */
  unpushed: number
  /** The commit whose runs are on show: the summary of the header holds only while it is the commit read. */
  readSha: string
  isRead: boolean
  isLoading: boolean
  failure: CiFailure
  /** The first line of what failed, or the reason of `no-api`. */
  error: string
  /** The runs of the commit read, one per workflow, in the list's order. */
  runs: CiRun[]
  view: CiView
  /** The run open in the detail, with its jobs. */
  run: CiRun | null
  jobs: CiJob[]
  /** The log open: its job, its last 200 lines, how many lines in all, or what failed. */
  log: { job: CiJob; lines: string[]; total: number; error: string; isLoading: boolean } | null
  /** The history's workflow and its last 20 runs, the newest first. */
  history: { workflow: string; runs: CiRun[] } | null
  workflows: CiWorkflow[]
  artifacts: CiArtifact[]
  /** The cache's entries; null where the provider lists none (GitLab). */
  caches: CiCacheEntry[] | null
  /** The dispatch being filled: the workflow, its fields and values, why the fields are free, what it warns. */
  dispatch: { workflow: CiWorkflow; fields: DispatchInput[]; values: string[]; free: string; why: string; warn: string; error: string } | null
  /** What the provider read last lacks, and why. */
  missing: Partial<Record<CiOp, string>>
  /** What the last action said, under the list ('' for nothing). */
  said: string
  watched: CiWatched[]
}

// ── The Git tab's Segurança sub-tab (change security-alerts) ─────────────────

/** The three kinds of GitHub security alert, as `alerts` in INTENT.md names them. */
export type SecurityKind = 'dependabot' | 'code-scanning' | 'secret-scanning'

/** A severity, normalized across the kinds (D4); `none` is a code scanning rule with no security severity. */
export type Severity = 'critical' | 'high' | 'medium' | 'low' | 'none'

/** Why one kind could not be read, tested in this order (D6). */
export type SecurityCause = 'rate-limit' | 'sso' | 'disabled' | 'no-analysis' | 'no-ghas' | 'no-permission' | 'timeout' | 'failed'

/** Where a secret was found: a commit's file and line, or only the type (an issue's title, …). Never the secret. */
export type SecretLocation = { type: string; path: string; line: number; commit: string }

/** One open alert, built from the projection's fields only (D3): no field the pane did not ask for. */
export type SecurityAlert = {
  /** `dependabot#2`: what `alerts` in INTENT.md names. */
  id: string
  kind: SecurityKind
  number: number
  severity: Severity
  /** The group's key (D4): `dependabot:npm/vitest`, `code-scanning:js/sql-injection`, `secret-scanning:<type>`. */
  group: string
  /** The group's name as drawn: `vitest (npm)`, the rule, the secret's type. */
  groupName: string
  /** The manifest, or `file:line`; '' for a secret (its places are read in the detail). */
  place: string
  url: string
  dependabot?: { ecosystem: string; pkg: string; manifest: string; scope: string; ghsa: string; cve: string; cvss: number | null; range: string; patched: string; summary: string; description: string }
  code?: { rule: string; ruleName: string; ruleDescription: string; tool: string; path: string; line: number; message: string }
  secret?: { type: string; typeName: string; validity: string; isBypassed: boolean; createdAt: string }
}

/** One kind as last read: its alerts, or why it failed (the alerts of before kept, stale). */
export type SecurityKindState = {
  isRead: boolean
  alerts: SecurityAlert[]
  /** More than 1000 open alerts of this kind: the list holds the first 1000. */
  isCut: boolean
  cause: SecurityCause | ''
  /** The HTTP status of the failure; 0 when gh said none. */
  status: number
  /** The alerts are from a read before the one that failed. */
  isStale: boolean
}

/** Why no kind could be read: the Issues sub-tab's causes, or a provider other than GitHub. */
export type SecurityFailure = '' | 'no-cli' | 'no-login' | 'no-repo' | 'unknown-host' | 'not-github' | 'failed'

/** The places of a secret alert, read in its detail and before its request (D3, D8). */
export type SecretPlaces = { locations: SecretLocation[]; cause: SecurityCause | ''; status: number; isLoading: boolean }

export type SecurityState = {
  forge: Forge | null
  failure: SecurityFailure
  error: string
  isLoading: boolean
  /** When the last read ended (the clock's ms); 0 before the first. */
  readAt: number
  kinds: Record<SecurityKind, SecurityKindState>
  /** The kind the list shows, or '' for all (spec "Filtro por tipo"). */
  filter: '' | SecurityKind
  /** The groups open, by key. */
  opened: string[]
  /** The alert whose detail shows, by id; '' for the list. */
  detail: string
  /** A secret alert's places, by id. */
  places: Record<string, SecretPlaces>
  /** The places of a group are being read for its request. */
  isAsking: boolean
}

/** NORMAL (the prompt has the keys), CODE (the pane has them), INSERT (a field has them). */
export type ModeName = 'normal' | 'code' | 'insert'

/** An operation git stopped in the middle of, for the person to finish. */
export type Operation = '' | 'merge' | 'rebase' | 'cherry-pick' | 'revert'

/** What the disk and git said at the last refresh. */
export type Repo = {
  root: string
  isRepo: boolean
  branch: string
  hasUpstream: boolean
  ahead: number
  behind: number
  changes: Change[]
  /** What git ignores here, as `status --ignored=matching` lists it (a folder ends in `/`). */
  ignored: string[]
  worktrees: Worktree[]
  entries: Entry[]
  diff: string
  /** The Files tab's preview, read again at every refresh. */
  preview: Preview
  /** Local branches other than the current one, most recent first. */
  branches: string[]
  /** Remote branches with no local copy, most recent first (`origin/x`). */
  remotes: string[]
  stashes: StashEntry[]
  /** The branch's last commits, newest first. */
  commits: CommitEntry[]
  /** The 10 newest tags. */
  tags: TagEntry[]
  /** Local branches whose upstream is gone from the remote. */
  gone: string[]
  /** The main branch (the remote's HEAD, else main, else master); '' when none is known. */
  mainBranch: string
  /** The names `git remote` gives. */
  remoteNames: string[]
  /** The remote of the current branch's upstream; '' without one. */
  upstreamRemote: string
  /** The current branch's upstream (`origin/x`); '' without one. */
  upstream: string
  operation: Operation
  /** Why there is no repository: git missing, or the folder is not one. */
  gitError: '' | 'missing' | 'not-repo'
}

/** The colors the pane paints with, from the Omarchy theme (neon without one). */
export type PaletteName =
  | 'cyan'
  | 'pink'
  | 'green'
  | 'yellow'
  | 'orange'
  | 'purple'
  | 'red'
  | 'muted'
  | 'ink'
  | 'surface'
  | 'text'

export type Palette = Record<PaletteName, string>

/** What the last look came from: `generation` is '' for the neon fallback. */
export type ThemeInfo = {
  generation: string
  name: string
  isDark: boolean
  palette: Palette
}

/** One language of the project and its share of the tracked bytes. */
export type OverviewLang = { name: string; share: number; color: string }

/** What the Projeto tab shows, as the collector last read it. */
/** One problem of a module, as `painel --json` gives it. */
export type ManualProblem = { txt: string; evid: string }

export type ManualModule = {
  num: string
  titulo: string
  arquivo: string
  /** Files changed since the analysis; null when unknown (no commit recorded, or one git cannot find). */
  alteracoes: number | null
  analisado?: boolean
  pendente?: boolean
  desatualizado: boolean
  /** By urgency: Crítica, Alta, Média, Baixa. */
  problemas: Record<string, ManualProblem[]>
  alterados: { lado: string; arquivo: string; origem: string }[]
  avisos: string[]
}

export type ManualMessage = { txt: string; arquivo?: string | null; linha?: number | null; segredo?: boolean }

/** What `manual.py painel --json` prints. */
export type ManualPanel = {
  raiz: string
  heads: Record<string, string | null>
  limiar: number
  modulos: ManualModule[]
  criticos: { txt: string; evid: string; modulos: string[] }[]
  contagem: Record<string, number>
  benchmarks: { titulo: string; data: string; resumo: string; arquivo: string; destaques: string[] }[]
  validacao: { erros: ManualMessage[]; avisos: ManualMessage[] }
  cobertura: { total: number; grupos: { grupo: string; arquivos: string[] }[] }
}

/** One read of the manual: what it said, or why there was nothing to say. */
export type ManualRead =
  | { kind: 'ok'; data: ManualPanel }
  | { kind: 'none' }
  | { kind: 'no-python' }
  | { kind: 'failed'; error: string }

/** The issues with the label manual-tecnico, by the problem their mark names (change manual-problems-to-issues). */
export type ManualIssuesState = {
  isRead: boolean
  isLoading: boolean
  /** The first line of the last read's failure; '' when it worked. */
  error: string
  /** More issues with the label than were read: duplicates cannot be ruled out. */
  isPartial: boolean
  /** The repository these were read from. */
  repo: string
  byId: Record<string, { number: number; state: 'open' | 'closed' }>
  /** While the issues of the visible problems are made: `criando 3 de 12…`; '' otherwise. */
  progress: string
}

// ── The Testes tab (change testing-tab) ─────────────────────────────────────

/** One test as `qualidade.py` normalizes it. */
export type TestCase = {
  arquivo: string
  nome: string
  /** What the filter of `x` uses (the node id in pytest). */
  id: string
  estado: 'passou' | 'falhou' | 'pulado'
  ms: number | null
  mensagem: string
}

/** The coverage of one code file. */
export type CoverageFile = { arquivo: string; pct: number; sem_cobertura: [number, number][] | null }

/** One run of the suite, as `qualidade/execucoes/<carimbo>.json` keeps it. */
export type TestRun = {
  carimbo: string
  runner: string
  tipo: 'todos' | 'arquivo' | 'falhados' | 'cobertura'
  comando: string[]
  duracao_ms: number
  saida: number
  tempo_esgotado: boolean
  saida_inicio: string
  sem_resultado: boolean
  aviso: string | null
  testes: TestCase[]
  cobertura: { total: number | null; dica: string | null; arquivos: CoverageFile[] } | null
  contagem?: { passou: number; falhou: number; pulado: number }
}

/** A scenario with no test, and the test that would link to it (change create-tests-from-specs, D3). */
export type MissingScenario = {
  cenario: string
  /** The spec it is in: the path under `specs/`. */
  dominio: string
  requisito: string
  /** Its spec.md; in a change, the delta's. */
  arquivo: string
  /** The other domains with a scenario of this name: a test must then name its domain. */
  repetido_em: string[]
  /** Some test has the scenario's name and names none of those domains. */
  sem_dominio: boolean
  /** The test's name in the project's runner (`função \`regra_nova\``); '' when it has no possible name. */
  nome_pedido: string
  /** Where the test goes, so that it names the domain (`módulo \`regras\``). */
  lugar: string
}

/** What `qualidade.py painel --json` prints. */
export type TestsPanel = {
  raiz: string
  config: Record<string, unknown> | null
  /** Why the config could not be used (`qualidade/config.json inválido: …`); null when it could or there is none. */
  config_erro: string | null
  /** The SHA-256 of the config read; null with none. */
  hash: string | null
  /** With no config: the runner the detection finds, or null for none. */
  detectado: string | null
  /** A run under way in this project, from the lock on disk (any session). */
  rodando: { argv: string[]; desde: number | null } | null
  execucoes: number
  ultima: TestRun | null
  cobertura: {
    carimbo: string
    total: number | null
    dica: string | null
    arquivos: CoverageFile[]
    diferenca_pp: number | null
    comparavel: boolean | null
    saida_inicio: string
  } | null
  /** null: no run of every test yet. */
  lentos: { arquivo: string; nome: string; ms: number }[] | null
  /** The last run of every test ran some, and the runner (cargo) times none of them. */
  lentos_sem_tempo: boolean
  instaveis: { arquivo: string; nome: string; passou: number; falhou: number }[]
  specs: {
    existe: boolean
    completa: boolean
    linhas: {
      tipo: 'spec' | 'change'
      nome: string
      arquivo: string
      total: number
      com_teste: number | null
      sem_teste: string[]
      faltam: MissingScenario[]
    }[]
  }
}

/** The `tests` atom: the last read of `qualidade/`, and what the tab is doing. */
export type TestsState = {
  isRead: boolean
  isLoading: boolean
  panel: TestsPanel | null
  /** Why `qualidade/` could not be read (python3 missing, the script failed); '' when it was. */
  error: string
  /** A run this session started and waits for: the short command (`rodando pest…`); '' when idle. */
  running: string
  /** What the last key said (`nenhum teste falhou na última execução`); '' for nothing. */
  notice: string
  /** While a key of the tab is armed: `rodar <argv>? t de novo confirma`. */
  confirm: string
  /** When the panel was read (ms); 0 for never. */
  at: number
}

/** The `manual` atom: the last read, kept through a read that ran out of time. */
export type ManualState = {
  isRead: boolean
  isLoading: boolean
  result: ManualRead | null
  /** When the result was read (ms); 0 for never. */
  at: number
  /** The last read ran out of time: `result` is the one before it. */
  isStale: boolean
}

export type Overview = {
  name: string
  root: string
  /** $HOME, for the compact path (`~/…`). */
  home?: string
  version?: string
  isRepo: boolean
  branch?: string
  isDetached: boolean
  hasUpstream: boolean
  ahead: number
  behind: number
  staged: number
  modified: number
  untracked: number
  conflicts: number
  stashes: number
  remote?: string
  commit?: { hash: string; subject: string; age: string }
  /** The last 3 commits, newest first (`commit` is the first). */
  commits?: { hash: string; subject: string; age: string }[]
  langs: OverviewLang[]
  stack: string[]
}

declare module 'claude-code' {
  interface PluginState {
    'ec-studio': { view: Shaped<View>; repo: Shaped<Repo>; theme: Shaped<ThemeInfo>; mode: Shaped<ModeName>; closed: Shaped<boolean>; overview: Shaped<Overview | null>; spec: Shaped<SpecProject>; doc: Shaped<Doc>; activity: Shaped<Activity>; issues: Shaped<IssuesState>; manual: Shaped<ManualState>; manualIssues: Shaped<ManualIssuesState>; tests: Shaped<TestsState>; ci: Shaped<CiState>; security: Shaped<SecurityState>; notice: Shaped<number[]>; legacy: Shaped<boolean> }
  }
}
