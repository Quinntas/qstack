# Thread brief

Fill in every `<...>` and drop what doesn't apply. Give facts the thread can't
find by itself, not a summary of the issue: it reads the issue.

```markdown
You own GitHub issue #<n> (<url>), layer <i> of <total> of the stack for epic
#<epic>. The master thread is `<master thread id>`: it controls the stack and
talks to the user. Read #<n>, #<epic> and AGENTS.md first, then <repo docs and
skills that matter here>.

## Goal
<What must be true for the user when this is done, in one or two sentences.>
<The user's own words, if they said something about this part.>

## Stack
#<a> (base `<base>`) → #<b> → **#<n> (you)** → #<c>
Your branch starts at `<sha>` (<what that commit gives you>).
Threads next to you: #<b> `<thread id>`, #<c> `<thread id>`.

## What you build on
<Exact names from the contract: flag, columns, types, functions, routes, paths.>
<Files another thread is changing, and who owns them.>

## Already decided (do not reopen)
- <decision, and why if it isn't obvious>
- Out of scope: <what belongs to which other issue>

## Look out for
- <known trap, risky path, or a question to answer before building>

## Phase 1: the contract   (only if another issue depends on this one)
Build only what the others need: <schema, types, API, flag>. Type-check and
commit it (push only if a thread on another machine needs it). Send the master
the SHA, the exact names, and anything the layers above must know. Then go on
with the rest without waiting for a reply.

## Phase 1: before the contract   (only if this issue is blocked)
Do what doesn't depend on #<blocker>: <cases, drafts, research>. Then end your
turn. The master sends you the commit to build on.

## Prove
<The behaviours to show, including roles, feature off, existing data, phone.>
Try it in the real app when it has UI, and keep the screenshots.

## Rules
- Do the work yourself in this worktree. Launch no other threads.
- Wait for the worktree setup to finish before you run anything.
- Use the `full-stop` skill, with the changes below. Never merge, enable
  auto-merge, or push to `<base>` or `<default>`.
- Once another branch sits on yours, only add new commits: no amend, rebase or
  force-push unless the master asks.
- <Limits on local stacks, ports and heavy checks on this machine.>
- Rerun a check that times out alone. Never raise a timeout or skip a test.
- Questions only the user can answer go to the master, with your recommendation.
- If the issue conflicts with the code in a way that changes the product, ask
  the master, and keep building the rest.

## PR
<Bottom layer: open the PR when the work is proven, base `<base>`.>
<Other layers: when proven and pushed, send "ready to stack" and stop. The
master replies with the commit to rebase onto. Then rebase, rerun the checks and
open the PR with base `<branch below>`. Don't wait for another go-ahead.>

A real PR, not a draft, following `file-pr`, with `Closes #<n>` (`Refs #<n>` if
part of the issue stays open) and `Part of #<epic>` on their own lines, and
desktop and phone screenshots for UI. Link the PR and the issue to this thread. Leave the GitHub stack to the master.
Then watch the PR and fix real CI failures and review findings.

## Report to the master with `t3_thread_send`
- contract committed
- ready to stack
- PR open
- every new head SHA after that, before others build on it
- CI and review finished

Each time: the head SHA, what you proved, what you could not check, and any
choice the user should know about. Say plainly when an earlier report was wrong.
```
