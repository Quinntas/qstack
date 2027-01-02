// Patterns agents reach for when the real fix is harder. Choose groups with `rules` in the config, narrow one with
// `ruleScopes`, switch one off with `rulesOff`, and write your own in `customRules`.
//
//   files     globs it reads, inside `sources`      everywhere  read outside `sources` too
//   tests     'skip' (default), 'only' or 'both'    allow       a line that matches, or the line above it, is accepted
//   text      'code' (default), 'uncommented', 'comments' or 'raw': see view() in rules.mjs
//   pattern   a global regular expression, or find(file, text) => positions
//   fix       what to do instead. It is the only thing the agent sees
//   example   {bad, good}: `selftest` plants them and fails when the rule does not tell them apart
const JS = '**/*.{js,jsx,ts,tsx,mjs,cjs,mts,cts}';
const TS = '**/*.{ts,tsx,mts,cts}';
const PY = '**/*.py';
const CS = '**/*.cs';
const QUARANTINE = /quarantine: #\d+ \S+/;

export const starterRules = [
  // Every language
  {
    id: 'workaround-comment', group: 'common', files: '**/*.{js,jsx,ts,tsx,mjs,cjs,py,cs,go,rs,java,kt,rb,css}', text: 'comments',
    pattern: /\b(?:hack|work-?around|for now|temporary fix|quick fix|band-?aid)\b/gi,
    fix: 'A comment that excuses a shortcut is copied as the normal way. Fix the cause, or open an issue and leave the comment out.',
    example: { bad: '// quick fix: wait for the other request\n', good: '// Sorted by date, newest first.\n' },
  },

  // TypeScript and JavaScript
  {
    id: 'explicit-any', group: 'typescript', files: TS, tests: 'both',
    pattern: /(?::\s*|\bas\s+|<\s*|,\s*|\|\s*)any\b(?=\s*(?:[;,)>=|[\]{}]|$))/gm,
    fix: 'Use the real type, a generic, or `unknown` and narrow it.',
    example: { file: undefined, bad: 'const row: any = load();\n', good: 'const any = 1; const row: unknown = load();\n' },
  },
  {
    id: 'suppression', group: 'typescript', files: JS, tests: 'both', text: 'comments',
    pattern: /@ts-(?:ignore|nocheck|expect-error)|(?:eslint|oxlint)-disable|biome-ignore/g,
    fix: 'Fix what the checker reports instead of silencing it.',
    example: { bad: '// @ts-ignore\n', good: '// The checker reads this file.\n' },
  },
  {
    id: 'swallowed-error', group: 'typescript', files: JS, text: 'uncommented',
    pattern: /\bcatch\s*(?:\([^)]*\)\s*)?\{\s*\}|\.catch\(\s*\(\s*\w*\s*\)\s*=>\s*(?:\{\s*\}|undefined|null)\s*\)/g,
    fix: 'An empty catch hides the failure from everyone. Handle the case you expect, and let the rest reach the error handler.',
    example: { bad: 'try { save(); } catch (error) {}\n', good: 'try { save(); } catch (error) { report(error); }\n' },
  },
  {
    id: 'utc-day', group: 'typescript', files: JS, text: 'uncommented',
    pattern: /toISOString\(\)\s*\.\s*(?:slice|substring|substr)\(\s*0\s*,\s*10\s*\)|toISOString\(\)\s*\.\s*split\(\s*["'`]T["'`]\s*\)/g,
    fix: "This is the day in UTC, which is tomorrow for part of the evening. Format the date in the user's time zone with Intl.DateTimeFormat.",
    example: { bad: "const day = now.toISOString().split('T')[0];\n", good: 'const at = now.toISOString();\n' },
  },

  // React
  {
    id: 'use-effect', group: 'react', files: JS, pattern: /\buse(?:Layout|Insertion)?Effect\s*\(/g,
    fix: 'Derive the value while rendering, load data with the data library, or put it in a named hook that cleans up (add the hooks folder to `ruleScopes`).',
    example: { bad: 'useEffect(() => setTotal(a + b), [a, b]);\n', good: 'const total = a + b;\n' },
  },
  {
    id: 'ui-timer', group: 'react', files: JS, pattern: /\b(?:setTimeout|setInterval|requestAnimationFrame|requestIdleCallback)\s*\(/g,
    fix: 'A timer in a component usually hides an ordering problem. Wait for the event or state itself.',
    example: { bad: 'setTimeout(() => input.focus(), 50);\n', good: 'onOpen(() => input.focus());\n' },
  },

  // Tests, in any language
  {
    id: 'test-sleep', group: 'tests', tests: 'only', everywhere: true,
    files: '**/*.{js,jsx,ts,tsx,mjs,cjs,py,cs}',
    pattern: /=>\s*setTimeout\(\s*\w+\s*,|\bwaitForTimeout\(|\b(?:time|asyncio)\.sleep\(|\bThread\.Sleep\(|\bTask\.Delay\(/g,
    fix: 'A sleep makes the test slow and still fails now and then. Wait for the event, or use fake timers.',
    example: { bad: 'await new Promise((done) => setTimeout(done, 500));\n', good: 'await once(server, "listening");\n' },
  },
  {
    id: 'skipped-test', group: 'tests', tests: 'only', everywhere: true, text: 'uncommented', allow: QUARANTINE,
    files: '**/*.{js,jsx,ts,tsx,mjs,cjs,py,cs}',
    pattern: /\b(?:it|test|describe)\.(?:skip|todo|only)\b|@(?:pytest\.mark|unittest)\.skip\b|\[(?:Fact|Theory)\(\s*Skip\s*=/g,
    fix: 'Fix the test or delete it. To skip it for a while, write `quarantine: #<issue> <why>` in a comment on the line above.',
    example: { bad: "it.skip('saves', () => {});\n", good: "// quarantine: #12 the fake server has no sessions yet\nit.skip('saves', () => {});\n" },
  },
  {
    id: 'test-retry', group: 'tests', tests: 'only', everywhere: true, files: JS,
    pattern: /\b(?:testTimeout|hookTimeout)\s*:|\bretr(?:y|ies)\s*:\s*[1-9]/g,
    fix: 'Retries and long timeouts hide a flaky test. Wait for the work it depends on.',
    example: { bad: "test('saves', { retry: 2 }, run);\n", good: "test('saves', run);\n" },
  },

  // Python
  {
    id: 'py-suppression', group: 'python', files: PY, tests: 'both', text: 'comments',
    pattern: /#\s*(?:type:\s*ignore|noqa|pyright:\s*ignore|pylint:\s*disable)/g,
    fix: 'Fix what the checker reports instead of silencing it.',
    example: { bad: 'import os  # noqa\n', good: 'import os  # used below\n' },
  },
  {
    id: 'py-swallowed-error', group: 'python', files: PY,
    pattern: /^[ \t]*except(?:\s+(?:Base)?Exception(?:\s+as\s+\w+)?)?\s*:\s*(?:pass\b|\.\.\.)|^[ \t]*except\s*:/gm,
    fix: 'This hides every failure, a typo included. Name the exception you expect and handle it.',
    example: { bad: 'try:\n    save()\nexcept Exception:\n    pass\n', good: 'try:\n    save()\nexcept FileNotFoundError:\n    create()\n' },
  },

  // C#
  {
    id: 'cs-suppression', group: 'csharp', files: CS, tests: 'both',
    pattern: /#pragma\s+warning\s+disable|\bSuppressMessage\s*\(|#nullable\s+disable/g,
    fix: 'Fix what the compiler reports instead of silencing it.',
    example: { bad: '#pragma warning disable CS8602\n', good: 'var name = user?.Name;\n' },
  },
  {
    id: 'cs-swallowed-error', group: 'csharp', files: CS, pattern: /\bcatch\s*(?:\([^)]*\)\s*)?\{\s*\}/g,
    fix: 'An empty catch hides the failure from everyone. Catch the exception you expect and handle it.',
    example: { bad: 'try { Save(); } catch { }\n', good: 'try { Save(); } catch (IOException e) { Report(e); }\n' },
  },

  // GitHub workflows
  {
    id: 'unpinned-action', group: 'workflows', everywhere: true, text: 'uncommented', files: '.github/{workflows,actions}/**/*.{yml,yaml}',
    pattern: /\buses:\s*["']?(?!\.\/|docker:)[\w./-]+@(?![0-9a-f]{40}\b)/g,
    fix: 'A tag can be moved to other code. Pin the action to a full commit SHA and name the version in a comment.',
    example: { file: '.github/workflows/planted.yml', bad: '      - uses: actions/checkout@v7\n', good: `      - uses: actions/checkout@${'a'.repeat(40)} # v7\n` },
  },
  {
    id: 'pull-request-target', group: 'workflows', everywhere: true, text: 'uncommented', files: '.github/workflows/*.{yml,yaml}',
    pattern: /\bpull_request_target\b/g,
    fix: 'This event gives a pull request from a stranger your secrets and write access. Use `pull_request`.',
    example: { file: '.github/workflows/planted.yml', bad: 'on: pull_request_target\n', good: 'on: pull_request\n' },
  },
];
