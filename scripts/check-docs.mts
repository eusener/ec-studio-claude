// Checks the mod's docs against hooks/tabs.ts (tasks.md 2.3 and 2.6): the
// keybindings example binds exactly the chords tabs.ts names, and the README's
// Teclado section shows every key of the map. The plugin test loader refuses
// .json and .md imports, so this runs under node, which strips the types:
//   node scripts/check-docs.mts
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { CHORDS, COMMON_KEYS, TAB_KEYS } from '../mods/ec-studio/hooks/tabs.ts'

const at = (path: string) => readFileSync(fileURLToPath(new URL(`../mods/ec-studio/${path}`, import.meta.url)), 'utf8')
const problems: string[] = []

// ── keybindings.example.json ──
const example = JSON.parse(at('keybindings.example.json')) as { bindings: { context: string; bindings: Record<string, string> }[] }
const bound = Object.assign({}, ...example.bindings.filter(one => one.context === 'Global').map(one => one.bindings))
const want = JSON.stringify(Object.entries(CHORDS).sort())
const got = JSON.stringify(Object.entries(bound).sort())
if (want !== got) {
  problems.push(`keybindings.example.json differs from tabs.ts\n  tabs.ts: ${want}\n  example: ${got}`)
}

// ── README: every key, in backticks, in the Teclado section ──
const readme = at('README.md')
const keyboard = readme.slice(readme.indexOf('## Teclado'), readme.indexOf('## Atalhos'))
const shown = new Set([...keyboard.matchAll(/`([^`]+)`/g)].flatMap(([, inner]) => [inner, ...(inner ?? '').split(/[–-]/)]))
const digits = (key: string) => /^[0-9]$/.test(key) && [...shown].some(one => /^[0-9]$/.test(one) && one <= key) && [...shown].some(one => /^[0-9]$/.test(one) && one >= key)
for (const { key } of [...COMMON_KEYS, ...Object.values(TAB_KEYS).flat()]) {
  if (!shown.has(key) && !digits(key)) {
    problems.push(`README.md: the key ${key} is not in the Teclado section`)
  }
}
// A run of chords is written `ctrl+x 1` a `ctrl+x 5`.
const runs = [...readme.matchAll(/`ctrl\+x (\d)` a `ctrl\+x (\d)`/g)].map(([, from, to]) => [Number(from), Number(to)] as const)
const inRun = (chord: string) => runs.some(([from, to]) => Number(chord.slice(-1)) >= from && Number(chord.slice(-1)) <= to)
for (const chord of Object.keys(CHORDS)) {
  if (!readme.includes(chord) && !inRun(chord)) {
    problems.push(`README.md: the chord ${chord} is not named`)
  }
}

// ── README: each tab's section names what the tab does ──
const sectionOf = (title: string) => {
  const from = readme.indexOf(`## ${title}`)

  return from === -1 ? '' : readme.slice(from, readme.indexOf('\n## ', from + 1))
}
const SECTIONS: Readonly<Record<string, readonly string[]>> = {
  'Aba Arquivos': ['`f`', '`e`', '`y`', '`@`', 'preview'],
  'Aba Diffs': ['`f`', '`e`', '`y`', '`@`', '`+N -M`'],
  'Aba Specs': [...TAB_KEYS.spec.map(one => `\`${one.key}\``), 'Changes', 'Detalhe', 'Docs', 'Deps', 'Issues', '`issues`', 'openspec doctor', 'openspec init', '90 000', 'Executar em worktree', '`setsid`', '`xdg-terminal-exec`', '`.env`', 'Antes do merge'],
  'Sub-aba Issues': [...TAB_KEYS.issues.map(one => `\`${one.key}\``), '`gh`', 'gh auth login', '`issues`', 'github.com', '60 segundos', '(arquivada)'],
  'Aba Projeto': ['/ec-projeto', 'project.json', '3 últimos commits', '20 segundos', 'Não consegui ler o projeto.', 'Resumo', 'Manual', ...TAB_KEYS.project.map(one => `\`${one.key}\``), '`r`', 'ec-studio:manual-tecnico', '`python3`', 'manual_tecnico/', 'DESATUALIZADO', '30 segundos', 'arquivo inválido no manifesto'],
  'Workbench': ['`.`', '`q`', '`esc`', 'ctrl+x 7', '/ec-workbench', '100 colunas', 'sem tela cheia aqui'],
  'Aba Testes': [...TAB_KEYS.tests.map(one => `\`${one.key}\``), '`r`', 'Execução', 'Cobertura', 'Lentos', 'Specs', 'qualidade/', 'qualidade/config.json', '30 execuções', '10 minutos', 'xdebug', 'pytest-cov', '`cargo test`', '`cargo-texto`', '`lcov`', '`cargo-llvm-cov`', '`llvm-tools`', 'doctests', 'ec-studio:qualidade', '`python3`', 'ctrl+x 6', 'criar <n> testes', 'describe("proxy-http", …)', 'há teste com este nome, sem o domínio'],
  'Sub-aba CI': [...TAB_KEYS.ci.map(one => `\`${one.key}\``), '`gh`', '`glab`', '`tea api`', '~/Downloads/ci-artifacts/', '.parcial', '500 MB', '30 segundos', '120 segundos', '6 horas', '`<ci-log>`', 'pipeline nova', '(indisponível)'],
  'Sub-aba Segurança': [...TAB_KEYS.security.map(one => `\`${one.key}\``), '`gh api`', '`ec-studio:security`', '`openspec-propose`', '`<alert-data>`', '`alerts`', '5 minutos', '1000', '`gh auth refresh -s security_events`'],
  'Aba Git': [...TAB_KEYS.git.filter(one => !['e', 'y', '@'].includes(one.key)).map(one => `\`${one.key}\``), 'Status', 'CI', 'Segurança', '`CI ✓ n`', 'Stash', 'Branches', 'Merge e rebase', 'Conflitos', 'Worktrees'],
}
for (const [title, words] of Object.entries(SECTIONS)) {
  const section = sectionOf(title)
  for (const word of words) {
    if (!section.includes(word)) {
      problems.push(`README.md: the section ${title} does not name ${word}`)
    }
  }
}

if (problems.length > 0) {
  console.error(problems.join('\n'))
  process.exit(1)
}
console.log(`docs match tabs.ts (${Object.keys(CHORDS).length} chords, ${new Set([...COMMON_KEYS, ...Object.values(TAB_KEYS).flat()].map(one => one.key)).size} keys)`)
