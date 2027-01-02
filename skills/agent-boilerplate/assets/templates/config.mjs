// What the commands of `node scripts/agent.mjs` do in this repository. This file is yours; the engine is not.
export default {
  /** A change is what differs from here. */
  base: {{BASE}},

  /** Prepares a fresh checkout. `prove` also runs it on the copy of the old code. */
  setup: {{SETUP}},

  /**
   * The repository's own tools, run by `check` when a changed file matches `when`.
   *   run      the command. {files} becomes the changed files that match, in batches
   *   fix      what `check --fix` runs instead
   *   hook     also run it on the staged files before each commit. Only for what takes a second
   *   alone    do not run it beside another step
   *   manual   a command `check` does not run. It tells the agent to run it, or to say that it did not. Add `why`
   */
  steps: {{STEPS}},

  /** Where the product code is. */
  sources: {{SOURCES}},
  /** Generated or copied files: no rule reads them. */
  ignore: {{IGNORE}},

  /** Starter rules, by group or by id: see scripts/agent/engine/starter-rules.mjs. */
  rules: {{RULES}},
  /** Narrows a starter rule, for example {'use-effect': {except: 'src/hooks/**'}}. */
  ruleScopes: {},
  /**
   * Your own rules. Each needs {id, files, pattern, fix, example: {bad, good}}. `fix` says what goes wrong and what to do.
   */
  customRules: [],

  layout: {
    /** [{files: 'src/**', style: 'kebab-case' | 'snake_case' | 'PascalCase' | 'camelCase', except: []}] */
    names: [],
    /** maxLines: {lines: 500, except: ['src/data/**']} */
    /** aliases: {'@/': 'src/'} */
    /** [{id: 'ui-without-server', from: 'src/ui/**', never: ['src/server/**'], fix: 'Call it through src/api.'}] */
    boundaries: [],
  },

  instructions: { file: {{INSTRUCTIONS}}, maxWords: {{MAX_WORDS}} },

  /** The pull request needs pictures when one of these changes. Empty: nothing here is visible. */
  // A clip may have 12 seconds and a GIF of 1.5 MB. For a game: clip: {bytes: 4_000_000}
  proof: { visible: {{VISIBLE}}, viewports: {{VIEWPORTS}} },
{{APP}}};
