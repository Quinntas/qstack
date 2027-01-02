---
name: agent-boilerplate
description: Set up, audit, teach or upgrade the tooling that lets coding agents verify their own work in a repository - rules with a ratchet, one check command, a local app with made-up data, before and after pictures and clips in pull requests, CI gates and agent evals. Use only when the user invokes it.
argument-hint: "[audit | learn | upgrade]"
disable-model-invocation: true
---

# Agent boilerplate

Agents do good work where they can see the result of it. This skill gives a repository one entry point,
`node scripts/agent.mjs`, with no dependencies, and the instructions and CI around it. `<skill>` below is the folder of this
file.

| The user asks for | Do |
| --- | --- |
| nothing more, or "set up" | [Set up](#set-up) |
| `audit` | [Audit](#audit). Change nothing |
| `learn` | [references/learn.md](references/learn.md) |
| `upgrade` | [Upgrade](#upgrade) |

## What holds in every mode

- **Keep what the repository has.** Its linter, test runner, hooks, dev command and instructions stay. They become steps
  of `check`. Propose a new tool only for a gap.
- **Make mistakes impossible, then visible, then written down.** A type is better than a rule, a rule is better than a
  sentence in AGENTS.md, and a sentence nobody needs is worse than nothing.
- **Each piece must answer a failure** that happened here or that will surely happen. Leave the rest out and say so.
- **Never touch production.** The local app gets its own containers, made-up data and made-up keys. If the app cannot run
  without a real credential, use a stand-in for that service, and ask before anything else.
- **Nothing new can merge, deploy or spend money.** No auto-merge, no paid agent in CI, no live eval without a yes.
- **Say what you did not run.**

## Set up

1. **Look.** Run `node <skill>/scripts/scaffold.mjs inspect`. Read the instructions, the workflows, the manifests, and how
   people start the app. Then find what went wrong here before: the last merged pull requests and their review comments
   (`gh pr list --state merged --limit 40 --json number,title,body`), reverts and repeated fixes in `git log`, and
   `node <skill>/scripts/corrections.mjs`, which lists what the user corrected in earlier sessions on this computer. Its
   output is private: quote none of it in a file, a commit or a pull request.

2. **Choose the tier** and tell the user in a few lines what you will add, what you leave out and why. Go on without waiting,
   unless the user asked for a plan or something has to be decided by them.

   | Tier | For | Adds |
   | --- | --- | --- |
   | `core` | libraries, CLIs, configuration | `check`, rules, secrets, instructions, hook, CI, `prove --run` |
   | `runnable` | anything people look at, and servers | `up`, `seed`, `pages`, `shot`, `audit`, proof with pictures and clips |
   | `factory` | repositories where agents do much of the work | evals, and a weekly sweep that files issues |

   When unsure, take the smaller one. A tier can be added later.

3. **Install** on a new branch: `node <skill>/scripts/scaffold.mjs install . --tier <tier>`. It overwrites nothing and names
   the files it kept. Merge what those lack by hand. `--no-ci` leaves GitHub Actions out.

4. **Fill it in.** Replace every `TODO(agent-boilerplate)`; the `instructions` guard fails until they are gone.
   - Checks, rules and instructions: [references/checks.md](references/checks.md)
   - The local app and the pictures, for a web app, an API, a CLI, a game or a native app:
     [references/app-and-proof.md](references/app-and-proof.md)
   - GitHub: [references/github.md](references/github.md)
   - Evals: [references/learn.md](references/learn.md#evals)

5. **Write the baseline**: `rules --write`, and `audit --write` once the app runs. If one rule finds hundreds of uses, ask
   whether to clean them now. Agents copy what they find, so the cleanup is often worth more than the rule. If the uses are
   right, the rule is wrong for this repository: narrow it or drop it.

6. **Prove it.** All of these, and read the output:
   - `selftest`, then `check --all`. Plant one real mistake, see `check` fail with a message that says what to do, and take
     it out again.
   - `runnable`: `setup`, `up`, `status`, `shot <page> --video`, `audit`, `down`, in a second worktree if the repository is
     used from several. Look at the pictures and the clip yourself.
   - A commit, so that the hook runs.

7. **Open the pull request** when the repository is on GitHub and the user asked for one or asked for the whole setup.
   Show in it the output of `selftest`, the planted mistake with its message, and the published pictures. Watch the new
   workflows once: a gate that never ran is not a gate. Do not merge it, and do not change branch protection. Say that
   `Check` and `Proof and baseline` are the two checks to require.

End with: what works and how you know, the command the user will use most, what you left out, and what you did not verify.

## Audit

Read only. Answer each question with the evidence, a file or a command you ran, then list at most five changes, the most
useful first, with what each would have prevented.

1. Can an agent learn in one command whether its change is good? How long does it take, and does the output name every failure?
2. Do the messages of the checks say what to do? Do the checks fail when they should? Break one on purpose in a scratch copy.
3. What can be silenced (`any`, disabled lint rules, skipped tests), and what stops that from growing?
4. Can the app start from a fresh clone without a real credential? Can two checkouts run at once?
5. Does a pull request show the change working, and does anything check that the proof is of this code?
6. Are the instructions short, true and in one place? Try each command they name.
7. Which correction did the user give more than once (`corrections.mjs`), and which check would have caught it?

## Upgrade

`node <skill>/scripts/scaffold.mjs upgrade . --dry-run`, then without `--dry-run`. It replaces the engine files nobody edited
and names the others with a command that compares them. Move such an edit to the config, or suggest it for the engine. Run
`selftest` and `check --all` afterwards.
