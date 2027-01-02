# Checks, rules and instructions

## Steps

`steps` in `scripts/agent/config.mjs` are the repository's own tools. The scaffold guessed them from the manifests. Run each
one and time it, then:

- Give it a `when` as narrow as the truth. A step that runs on every change is a step people learn to avoid.
- Use `{files}` for tools that take files, such as a formatter or a linter.
- Set `hook: true` only for what takes a second.
- Mark what needs a service or much time as `manual`, with `why`. `check` then tells the agent to run it or to say that it did
  not. A suite that is skipped in silence gets reported as passing.
- Everything that is reported is an error. Agents ignore warnings, so turn each into an error or switch it off.

If the repository has its own entry point, such as `./dev` or a `justfile`, let it call `node scripts/agent.mjs check`, or
make its command a step. Two commands that answer the same question will disagree.

## Rules

Starter rules come in groups: `common`, `typescript`, `react`, `tests`, `python`, `csharp`, `workflows`. Each stops a
shortcut agents take when the real fix is harder. They are a ratchet: what exists is in `baseline.json`, and only growth
fails.

Prefer the repository's linter for a rule it already has. Write a rule here when no linter has it, or when the message has to
name something of this repository:

```js
customRules: [{
  id: 'money-as-number',
  files: 'src/**/*.ts',
  pattern: /\bprice\s*:\s*number\b/g,
  fix: 'Prices are whole cents. Use `Cents` from src/money.ts, or rounding loses money.',
  example: { bad: 'type Item = { price: number };\n', good: 'type Item = { price: Cents };\n' },
}],
```

- `fix` is the whole lesson. Say what goes wrong and what to use instead, for somebody who read nothing else.
- `example` is the test. `selftest` plants both and fails when the rule cannot tell them apart.
- `text` chooses what it reads: `code` leaves strings and comments out, `uncommented` keeps the strings, `comments`, `raw`.
- For a check that a pattern cannot do, give `find(file, text)` and return positions.

`layout` holds the other common ones: file names, the longest file, import aliases, and who may import whom. Take the
boundaries from how the code is today. A rule that describes a wish fails on the first day.

Good sources for a first set of custom rules are the corrections that came up twice, and the review comments that say "we
already have a helper for this".

## Instructions

One file holds them. Claude Code reads `CLAUDE.md`, and the other agents read `AGENTS.md`, so `CLAUDE.md` is the one line
`@AGENTS.md`. A repository that has only `CLAUDE.md` keeps it. If both exist with different text, merge them into `AGENTS.md`
after showing the user what conflicts.

Write only what an agent cannot find out by looking: which example to copy, what reaches production, which surfaces a change
is forgotten on, and the order of things. Leave out the folder tree, the stack, and anything `--help` prints. Every line
is read in every session. When a rule starts to cover a sentence, delete the sentence.

Long subjects get a page in `docs/` and a row in the table "Read before you change".

Skills of the repository live in `.agents/skills/<name>/SKILL.md`. Claude Code only finds `.claude/skills`, so
`instructions --write` makes a short pointer there. Edit the original, never the pointer.

## Tests

`docs/testing.md` says when a test is worth keeping. Agents write many that repeat the code or check that a mock was called.
Adapt the page to the repository and keep its question: which mistake would this test catch, and could a person make it?
