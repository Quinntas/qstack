# {{NAME}}

TODO(agent-boilerplate): two sentences. What this is, and who uses it.

## Read before you change

| You are changing | Read |
| --- | --- |
| The checks, the local app, proof for a pull request | [docs/agent-tooling.md](docs/agent-tooling.md) |
| A test | [docs/testing.md](docs/testing.md) |
| TODO(agent-boilerplate) | one row for each subject that has its own page |

## Work like this

1. Find the closest existing example and follow it. TODO(agent-boilerplate): name the folder to copy.
2. In a new checkout run `node scripts/agent.mjs setup`. If `.agent-work/setup-running` exists, wait for `setup-done`.
3. Before you push, run `node scripts/agent.mjs check`. It names every failure and keeps the whole output in a file, so one
   run is enough. Start it in the background if it can take more than a minute.
4. Show that the change works, not only that tests pass. What to show is in the pull request template.
5. Fix the cause of a failure. Never raise a baseline, silence a rule or skip the hook.

## Ways to hurt yourself

- TODO(agent-boilerplate): what reaches production or real data, and the one allowed way to look at it.
- Never commit a credential. One that was pushed must be replaced.
- Stop only processes you started. Other agents work on this machine: never kill by name.

## Hit every surface

TODO(agent-boilerplate): the places a change is usually forgotten in this repository. Delete this section if there is none.

## Answers

Say what you did not check. Read a result before you say that it passed.
