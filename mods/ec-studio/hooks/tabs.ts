// tabs.ts: the pane's tabs, in order, with the engine action each chord from
// the prompt borrows. The one source for the row above the prompt, the tab
// row, the help and the NORMAL legend; keybindings.example.json binds the same
// chords to the same actions (tests/tabs.test.tsx keeps them equal).
//
// A mod has no key of its own from the prompt: each chord borrows an engine
// action that only acts in a window of Claude Code's own, and the person binds
// it to a ctrl+x chord in ~/.claude/keybindings.json. The eight actions are the
// ones ec-ide and ec-spec already borrowed (design D4); the Testes tab took
// ec-spec's settings:sortByTokens and ctrl+x 6, the Workbench moved to
// ctrl+x 7 (change testing-tab, D7).
import type { GitSubTab, ProjectSubTab, SubTab, Tab, TestsSubTab } from '../types'

export type TabDef = {
  readonly tab: Tab
  /** The label in a narrow pane (the dock). */
  readonly short: string
  /** The label from WIDE_COLUMNS on. */
  readonly label: string
  readonly action: string
  readonly chord: string
}

export const TABS: readonly TabDef[] = [
  { tab: 'files', short: 'Arq', label: 'Arquivos', action: 'app:toggleDiffNoiseFilter', chord: 'ctrl+x 1' },
  { tab: 'diff', short: 'Dif', label: 'Diffs', action: 'app:toggleDiffPreSession', chord: 'ctrl+x 2' },
  { tab: 'git', short: 'Git', label: 'Git', action: 'app:cycleDiffBase', chord: 'ctrl+x 3' },
  { tab: 'spec', short: 'Spc', label: 'Specs', action: 'app:toggleReplTab', chord: 'ctrl+x 4' },
  { tab: 'project', short: 'Prj', label: 'Projeto', action: 'settings:periodDay', chord: 'ctrl+x 5' },
  { tab: 'tests', short: 'Tst', label: 'Testes', action: 'settings:sortByTokens', chord: 'ctrl+x 6' },
]

/** The Git tab's sub-tabs, in order: [ and ] go round them there (changes provider-ci and security-alerts); `short` in a narrow pane. */
export const GIT_SUBTABS: readonly { readonly subtab: GitSubTab; readonly label: string; readonly short: string }[] = [
  { subtab: 'status', label: 'Status', short: 'Status' },
  { subtab: 'ci', label: 'CI', short: 'CI' },
  { subtab: 'security', label: 'Segurança', short: 'Seg' },
]

/** The Git sub-tab `step` places from `from`, going round. */
export const stepGitSubtab = (from: GitSubTab, step: number): GitSubTab => {
  const at = GIT_SUBTABS.findIndex(one => one.subtab === from)
  const next = (at + step + GIT_SUBTABS.length) % GIT_SUBTABS.length

  return GIT_SUBTABS[next]?.subtab ?? 'status'
}

/** The Specs tab's sub-tabs, in order: [ and ] go round them. */
export const SUBTABS: readonly { readonly subtab: SubTab; readonly label: string }[] = [
  { subtab: 'changes', label: 'Changes' },
  { subtab: 'detail', label: 'Detalhe' },
  { subtab: 'docs', label: 'Docs' },
  { subtab: 'deps', label: 'Deps' },
  { subtab: 'issues', label: 'Issues' },
]

/** The sub-tab `step` places from `from`, going round. */
export const stepSubtab = (from: SubTab, step: number): SubTab => {
  const at = SUBTABS.findIndex(one => one.subtab === from)
  const next = (at + step + SUBTABS.length) % SUBTABS.length

  return SUBTABS[next]?.subtab ?? 'changes'
}

/** The Projeto tab's sub-tabs, in order: [ and ] go round them there. */
export const PROJECT_SUBTABS: readonly { readonly subtab: ProjectSubTab; readonly label: string }[] = [
  { subtab: 'summary', label: 'Resumo' },
  { subtab: 'manual', label: 'Manual' },
]

/** The Projeto sub-tab `step` places from `from`, going round. */
export const stepProjectSubtab = (from: ProjectSubTab, step: number): ProjectSubTab => {
  const at = PROJECT_SUBTABS.findIndex(one => one.subtab === from)
  const next = (at + step + PROJECT_SUBTABS.length) % PROJECT_SUBTABS.length

  return PROJECT_SUBTABS[next]?.subtab ?? 'summary'
}

/** The Testes tab's sub-tabs, in order: [ and ] go round them there. */
export const TESTS_SUBTABS: readonly { readonly subtab: TestsSubTab; readonly label: string }[] = [
  { subtab: 'run', label: 'Execução' },
  { subtab: 'coverage', label: 'Cobertura' },
  { subtab: 'slow', label: 'Lentos' },
  { subtab: 'specs', label: 'Specs' },
]

/** The Testes sub-tab `step` places from `from`, going round. */
export const stepTestsSubtab = (from: TestsSubTab, step: number): TestsSubTab => {
  const at = TESTS_SUBTABS.findIndex(one => one.subtab === from)
  const next = (at + step + TESTS_SUBTABS.length) % TESTS_SUBTABS.length

  return TESTS_SUBTABS[next]?.subtab ?? 'run'
}

/** From this width on, the tab row shows the long labels. */
export const WIDE_COLUMNS = 60

// From the prompt, this chord enters CODE (and opens a closed pane).
export const ENTER_ACTION = 'diff:previousSource'
export const ENTER_CHORD = 'ctrl+x 0'

// From the prompt, this chord opens or closes the Workbench.
export const WORKBENCH_ACTION = 'settings:periodWeek'
export const WORKBENCH_CHORD = 'ctrl+x 7'

/** `1-6`: the digits that pick a tab in CODE. */
export const TAB_DIGITS = `1-${TABS.length}`
/** `ctrl+x 1-6`: the run of chords from the prompt. */
export const RUN_CHORDS = `ctrl+x 1-${TABS.length}`
export const labelsOf = (defs: readonly TabDef[]): string => defs.map(def => def.label).join(' · ')

// ── The key map in CODE (spec studio-modal-keyboard) ─────────────────────────
// One table for the help, the README and the tests; each tab's code arms its
// own keys, and a test holds every key it draws to this table.

export type KeyDef = { readonly key: string; readonly words: string }

/** The keys every tab has. */
export const COMMON_KEYS: readonly KeyDef[] = [
  { key: 'j', words: 'desce o cursor' },
  { key: 'k', words: 'sobe o cursor' },
  { key: 'l', words: 'aciona a linha' },
  { key: 'h', words: 'volta um nível' },
  { key: 'g', words: 'primeira ou última linha' },
  ...TABS.map((def, index) => ({ key: String(index + 1), words: def.label })),
  { key: '[', words: 'sub-aba anterior (Git, Specs, Projeto e Testes)' },
  { key: ']', words: 'próxima sub-aba (Git, Specs, Projeto e Testes)' },
  { key: '0', words: 'ajuda' },
  { key: '-', words: 'recolhe' },
  { key: 'r', words: 'atualiza' },
  { key: '.', words: 'Workbench' },
  { key: 'q', words: 'sai do Workbench' },
]

/** Each tab's own keys; `issues` is the Specs tab's Issues sub-tab, `ci` and `security` the Git tab's CI and Segurança sub-tabs (D2 of provider-ci, D11 of security-alerts). */
export const TAB_KEYS: Readonly<Record<Tab | 'issues' | 'ci' | 'security', readonly KeyDef[]>> = {
  files: [
    { key: 'f', words: 'filtro' },
    { key: 'e', words: 'Helix' },
    { key: 'y', words: 'envia ao agente' },
    { key: '@', words: 'envia ao agente' },
  ],
  diff: [
    { key: 'f', words: 'filtro' },
    { key: 'e', words: 'Helix' },
    { key: 'y', words: 'envia ao agente' },
    { key: '@', words: 'envia ao agente' },
  ],
  git: [
    { key: 'a', words: 'stage de tudo' },
    { key: 'u', words: 'unstage de tudo' },
    { key: 'i', words: 'mensagem do commit' },
    { key: 'm', words: 'gera a mensagem (a do merge, com um merge à espera)' },
    { key: 'c', words: 'commit' },
    { key: 's', words: 'push' },
    { key: 't', words: 'fetch' },
    { key: 'p', words: 'pull' },
    { key: 'w', words: 'stash' },
    { key: 'n', words: 'nova branch (nova worktree na seção Worktrees)' },
    { key: 'b', words: 'trocar branch' },
    { key: 'v', words: 'merge, rebase ou cherry-pick (num branch); histórico ou blame (num arquivo)' },
    { key: 'd', words: 'deletar branch (no remoto, numa remota)' },
    { key: 'x', words: 'descartar' },
    { key: 'o', words: 'continuar' },
    { key: 'z', words: 'abortar ou remover worktree' },
    { key: 'e', words: 'Helix' },
    { key: 'y', words: 'envia ao agente (fora dos arquivos, numa operação parada: todos os conflitos ou a revisão do merge)' },
    { key: '@', words: 'envia ao agente' },
  ],
  ci: [
    { key: 'v', words: 'log do job (no detalhe)' },
    { key: 'y', words: 'manda o log ao agente (no prompt, sem enviar)' },
    { key: 'o', words: 'abrir no navegador' },
    { key: 'a', words: 'rodar tudo de novo (dois toques)' },
    { key: 's', words: 'rodar de novo só o que falhou (dois toques)' },
    { key: 'x', words: 'cancelar (dois toques)' },
    { key: 'd', words: 'disparar um workflow (dois toques)' },
    { key: 't', words: 'histórico de um workflow' },
    { key: 'b', words: 'artefatos do run (baixa em ~/Downloads/ci-artifacts)' },
    { key: 'w', words: 'ligar ou desligar um workflow (dois toques)' },
    { key: 'c', words: 'cache do CI (apagar, dois toques)' },
  ],
  // l (detalhe, ou abre e fecha o grupo), h (volta) and r (lê de novo) are the common keys.
  security: [
    { key: 'n', words: 'change de correção do grupo (agente de segurança e openspec-propose, no prompt, sem enviar)' },
    { key: 'o', words: 'abrir no navegador (alerta, ou os alertas do grupo)' },
    { key: 't', words: 'filtro por tipo: todos, Dependabot, code scanning, secret scanning' },
  ],
  spec: [
    { key: 'x', words: 'executar' },
    { key: 'w', words: 'executar em worktree, numa sessão nova (dois toques se ela já existe ou há dependência pendente)' },
    { key: 'v', words: 'revisar' },
    { key: 'y', words: 'validar' },
    { key: 'z', words: 'arquivar' },
    { key: 'b', words: 'branch da change' },
    { key: 'n', words: 'nova change' },
    { key: 's', words: 'reconciliar' },
    { key: 'f', words: 'filtro' },
    { key: 'e', words: 'Helix' },
    { key: 'i', words: 'editar' },
    { key: 'a', words: 'nova issue da change' },
  ],
  issues: [
    { key: 'e', words: 'ler no Helix' },
    { key: 'n', words: 'change da issue' },
    { key: 'o', words: 'abrir no navegador' },
    { key: 'c', words: 'comentar' },
    { key: 'x', words: 'fechar' },
    { key: 'f', words: 'filtro' },
    { key: 'l', words: 'change vinculada' },
    { key: 'a', words: 'nova issue' },
    { key: 'm', words: 'problemas do manual (e volta às issues)' },
    { key: 'i', words: 'cria as issues dos problemas visíveis sem issue (dois toques)' },
    { key: 'p', words: 'tipo do host próprio (GitLab ou Gitea/Forgejo)' },
    { key: 't', words: 'remoto das issues (com mais de um remoto)' },
  ],
  // The Manual sub-tab's keys; the Resumo has none of its own.
  project: [
    { key: 'u', words: 'atualizar o módulo do cursor, ou os desatualizados (~15 min e ~250 mil tokens por módulo)' },
    { key: 'n', words: 'novo módulo (~15 min, ~250 mil tokens)' },
    { key: 'b', words: 'benchmark de uma change' },
    { key: 'c', words: 'criar o manual (sem manual; cada módulo criado ~15 min e ~250 mil tokens)' },
    { key: 'i', words: 'regenerar o índice (dois toques)' },
    { key: 'o', words: 'abrir no navegador (módulo, benchmark ou índice)' },
  ],
  tests: [
    { key: 't', words: 'roda todos os testes' },
    { key: 'a', words: 'roda os testes do arquivo do cursor (Execução e Lentos)' },
    { key: 'x', words: 'roda só os que falharam na última execução' },
    { key: 'c', words: 'roda todos com cobertura' },
    { key: 'f', words: 'filtro' },
    { key: 'e', words: 'Helix no arquivo do cursor' },
    { key: 'n', words: 'pede ao agente os testes que faltam (Specs), sem enviar' },
    { key: 'y', words: 'envia ao agente a falha do cursor' },
    { key: '@', words: 'envia ao agente' },
  ],
}

/** The chords from the prompt, as keybindings.json binds them. */
export const CHORDS: Readonly<Record<string, string>> = Object.fromEntries([
  [ENTER_CHORD, ENTER_ACTION],
  ...TABS.map(def => [def.chord, def.action]),
  [WORKBENCH_CHORD, WORKBENCH_ACTION],
])
