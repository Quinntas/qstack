# Agent tooling

`node scripts/agent.mjs --help` lists the commands. What they do here is set in
[scripts/agent/config.mjs](../scripts/agent/config.mjs). `scripts/agent/engine` comes from
[qstack](https://github.com/Quinntas/qstack) and is the same in every repository, so change the config and not the engine.
`/agent-boilerplate upgrade` updates it.

## Checks

`check` runs on the files that differ from the base branch, committed or not. Everything it reports is an error. Its last
lines say what it did **not** run.

| Guard | Owns |
| --- | --- |
| `secrets` | Credentials in files |
| `rules` | The ratchet: patterns that hide a cause, file names and sizes, who may import whom |
| `instructions` | The length of the instructions, links, the pointers in `.claude/skills` |
| `selftest` | Breaks each guard on purpose, so that none of them checks nothing |

`scripts/agent/baseline.json` holds the uses that existed when a rule arrived. A file may lose some and never gain any.
After a cleanup, run `rules --write`. Raising it fails the pull request without the label `allow-baseline-growth`.

## Adding a rule

When the same correction comes up twice:

1. Make the mistake impossible, with a type or a smaller API.
2. Otherwise add a rule to `customRules`. Its `fix` says what goes wrong and what to do instead, for somebody who never read
   this page. Its `example` has a case to catch and one to leave alone.
3. Run `selftest`, then `rules --write`.
4. Delete the sentence in the instructions that the rule replaces.

## Proof in a pull request

| The change | What to show |
| --- | --- |
| A bug people can see | `prove <page> --flow flow.mjs`: the flow throws on the old code and passes on the new |
| How something looks | `shot <page> --before` before you edit, `shot <page>` after. `--new` for a screen that did not exist |
| Motion, dragging, several steps | The same with `--video` |
| A command, an API, a library | `prove --run "<command>" --name <what>` |
| Nothing visible | The result of `check`, and one line that says why there are no pictures |

`publish` uploads the files and prints the Markdown. Both `desktop` and `mobile` are needed when the app is used on both.
Open every picture and watch every clip first. Show made-up data only: everyone who can read the repository sees them.

CI compares the pictures with the code: a visible file that changed after the capture makes them too old. The label
`no-visual-change` is for a change of visible files that looks the same.

`scripts/agent/evals/cases.mjs`, when it exists, holds the situations where agents failed here. `eval` lists them. A live run
costs money, so ask first.
