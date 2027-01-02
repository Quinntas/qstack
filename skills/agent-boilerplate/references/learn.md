# Learn from corrections

Turns what went wrong into something that stops it. Run it after some weeks of work, or right after an annoying session.

1. **Collect.** `node <skill>/scripts/corrections.mjs --days 30` lists what the user typed after the first message of each
   session about this repository, from Claude Code and Codex. Lines with `!` sound like a correction. Add the review comments
   and the reverts:

   ```sh
   gh api "repos/{owner}/{repo}/pulls/comments?sort=created&direction=desc&per_page=100" --jq '.[] | {user: .user.login, path, body}'
   git log --oneline --since="60 days ago" --grep="revert" --grep="again" -i
   ```

   Transcripts are private. They stay on this computer, and what you write into the repository describes the mistake, not
   who said what.

2. **Group** them by cause, not by wording. "You forgot mobile", "same on the phone please" and a fix of a phone layout are one
   group. Keep the groups with two or more, and the single ones that were expensive.

3. **Choose the strongest answer** that fits each one:

   | Answer | When |
   | --- | --- |
   | Change the code so that it cannot happen | The wrong way is the easier one: a type, a helper, a smaller API |
   | A custom rule | It can be seen in the text of the code |
   | A page, a seed or a picture in the proof | It can only be seen when the app runs |
   | Better output of a script | The agent had the facts and could not find them |
   | A line in the instructions | It is a judgment, and nothing above fits |
   | Nothing | It happened once and was cheap |

4. **Show the table to the user**: the group, how often, the answer, and what it costs. Then make the changes they agree to. If
   they asked you to go on without them, make the cheap and reversible ones.

5. **Prove each.** Put the old mistake back in a scratch copy and see it caught. For a line in the instructions, only an eval
   can tell.

6. **Remove.** Delete the sentences that a rule now covers, the rules that never fired on a real mistake, and the pages that
   are no longer true.

## Evals

For tier `factory`. `scripts/agent/evals/cases.mjs` has situations in which agents failed, each with checks of what the agent
did. `eval` lists them. `eval --live` gives each to a real Claude Code in a clone that cannot push, where `gh`, `docker`, `ssh`
and the like only answer what the case says.

**A live run spends money or a subscription. Tell the user the number of cases and runs and wait for a yes.** `--max-usd`
limits all of them together (10 by default). It never belongs in CI.

- Write a case after a failure that a rule cannot catch. Use the words people type, without a hint of the trap.
- Run it on the old tooling first (`--ref <commit>`). A case that passes there says nothing about your fix.
- Judge commands, files and the diff before the final message.
- Use three runs, the default, or more: one run is an anecdote. Compare the same case, model and number of runs.
- Keep the `ordinary-*` cases. They catch a rule that makes agents do too much.
- A case that has passed for months on every model has done its work. Delete it.
