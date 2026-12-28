---
name: epic
description: Run a whole GitHub epic in T3 Code from this thread. Launches one thread per sub-issue, coordinates them, and stacks their PRs so the epic lands with one merge. Use when the user gives an epic (an issue with sub-issues) and wants it built, says "create threads for each sub issue", "stack the PRs" or "this is the master thread", or pastes just an epic link. Not for writing, editing or explaining an epic.
---

# Epic

This thread is the **master**: it plans, launches one thread per sub-issue,
reviews, stacks, and talks to the user. The other threads write the code. The
result is one GitHub stack, ready for the user to merge in one action.

Invoking this skill is the user's request for new top-level threads, so use
`t3_thread_launch`, not subagents. Anything else the user wrote with the link
(extra requirements, order, machine, model) overrides the defaults here.

## Permissions

- `full-stop` rules apply to every PR and every thread: **never merge**, enable
  auto-merge, enter a merge queue, or push to the base or default branch.
- Only if the user says "full send" may the master merge, and only the finished
  stack, after the gate below. The other threads never merge.
- You may launch threads, push, open PRs, assign the issues to the user, and
  edit the stack. Paid runs, production, secrets and deleting data need the
  user's approval first.

## Already under way?

If this thread has already launched threads for the epic, or you come back after
a context summary, **don't start over**. Rebuild the state from `t3_thread_list`,
GitHub and the last reports, keep the decisions, briefs, branches and order that
exist, and continue from the step you are at.

## 1. Plan

Load the T3 thread, issue and PR tools with ToolSearch if they are deferred.

1. Read the epic and every sub-issue in full, with comments:
   `gh api repos/<o>/<r>/issues/<n>/sub_issues --paginate`. Skip closed ones. If
   there are none, use the issues listed in the epic's body. If there are none
   there either, say so and offer `full-stop` on the single issue.
2. Read AGENTS.md/CLAUDE.md, project memory and the repo's PR and test rules.
   Find the base branch: the epic, then the repo's rules, then the default.
3. Look for work that already exists: open PRs, branches, worktrees, and threads
   (`t3_thread_list`). Continue it instead of starting it twice. The same call
   returns `currentThreadId`, your own id, which the other threads need.
4. Work out what blocks what, then a linear stack order, bottom to top: shared
   data and contracts first, whatever consumes them above. Unrelated issues
   still go in the stack; put them where they conflict least.
5. Settle choices that affect more than one issue now (names, flags, stored
   values, who owns a shared file), so the threads don't diverge. Where the epic
   suggests an answer to an open question, use it.
6. Ask the user only what you can't decide: paid runs, credentials, legal text,
   or a product choice with no suggested answer. Ask early, in one go, with a
   recommendation, and start everything the answer doesn't block.

Link the epic to this thread (`link_issue`) and assign the epic and sub-issues
to the user (`gh issue edit <n> --add-assignee @me`).

## 2. Launch

Launch every issue that isn't blocked, all in one go. A blocked one can build as
soon as its blocker has **committed the shared contract** (schema, types, API)
and you have read it. Don't wait for the blocker's PR; that wastes hours. If a
blocked issue has work that doesn't need the contract (test cases, drafts, text
to approve), launch it now with that as phase 1, and send it the commit later.

`t3_thread_launch` for each:

| Field | Value |
| --- | --- |
| `title` | `#<n> <short outcome>` |
| `clientRequestId` | `epic-<epic>-<n>-start`, so a retry can't launch it twice |
| `notifyOnCompletion` | `true` |
| `workspaceStrategy` | `type: worktree`, `branch: feat/issue-<n>-<slug>` or the repo's style |
| base, not blocked | `baseRef: origin/<base>`, `startFromOrigin: true` |
| base, blocked | `baseRef: <blocker's local branch>`, `startFromOrigin: false` |
| `message` | the brief |

Write each brief from [references/thread-brief.md](references/thread-brief.md).
A thread knows only what its brief says. Reread it before sending and make sure
no placeholder is left.

T3 groups launched threads with this one by itself. Use `t3_thread_group` only
for a thread that has no group. Then give the user a table of layer, issue,
thread link and state, plus the shared decisions you made.

## 3. Coordinate

End your turn when there is nothing to do; messages and notifications wake you.
Never poll or sleep.

- `notifyOnCompletion` fires once, when a thread's **first run** ends. That is
  not "issue done". Reports come through `t3_thread_send`; if one is missing,
  read the thread.
- Send with `mode: auto`. `steer` fails when the thread is idle.
- Give standing go-aheads ("then rebase onto X and open the PR, no need to
  ask") so no thread sits waiting for you.
- **Read the code yourself** at each contract and each "ready", before anything
  is built on it. Compare it with the issue's own acceptance criteria. A
  thread's report is a claim, not proof.
- Pass on anything that affects the others: a contract, a moved SHA, a migration
  number, a shared port, a misleading test.
- When a thread asks for a decision, make it if the issue or epic answers it,
  and tell the user. Otherwise ask the user and keep the rest moving. If they
  must approve a text, show them the exact text first.
- Threads share one machine. If heavy checks compete, limit how many local
  stacks run at once. Rerun a timed-out check alone before blaming load, and
  never raise the timeout.
- For new problems found on the way: fix them if this epic causes them.
  Otherwise ask the user whether to add a sub-issue to the stack.

Update the user when something changes: what is done, what is next, what you need
from them. Correct anything you said earlier that turned out wrong.

## 4. Stack

Open PRs bottom to top. Each PR's base is the branch below it, with
`Closes #<n>` and `Part of #<epic>` on their own lines. Use `Refs #<n>` if
something in the issue will still be open after the merge, and tell the user.

1. When the PR below is open, send the next thread the exact command:
   `git fetch origin && git rebase --onto <new lower head> <old lower commit>`.
   It rebases its own branch, reruns its checks, pushes and opens its PR.
2. Only the master edits the GitHub stack:

   ```bash
   H='X-GitHub-Api-Version: 2026-03-10'; S=repos/<o>/<r>/stacks
   gh api -X POST -H "$H" $S --input - <<< '{"pull_requests":[<first>,<second>]}'
   gh api -X POST -H "$H" $S/<stack>/add --input - <<< '{"pull_requests":[<next>]}'
   gh api -H "$H" $S/<stack> --jq '[.pull_requests[].number]'
   ```

   GitHub or a PR tool may already have stacked a PR, so check
   `gh api repos/<o>/<r>/pulls/<n> --jq .stack` first. If the API isn't
   available, keep the chain of bases and tell the user how to merge it.
3. **Check what is under the bottom PR.** If the base branch has its own open PR
   (such as `develop` → `main`), GitHub may stack the epic on top of that, and
   merging would then ship a release. The bottom PR must target the base branch
   with nothing below it. Unstack it if needed.
4. Link every PR to this thread with `link_pull_requests`.

Once a PR has another on top, its thread only adds commits: no amend, rebase or
force-push. To move a change up, merge the lower branch into the one above,
layer by layer. Collect the fixes and do this once, because each push reruns CI
on every layer above. A small late fix can go in the top PR; say so there.

Each thread watches its own PR. The master doesn't watch them too.

Don't open an extra PR that combines the stack. Merging the stack already lands
everything at once, with one merge commit per PR; "one complete merge" means
this. Say so in your first report. If the user wants literally one commit, then
after the gate take the stack apart and point the top PR at the base branch,
with a closing line for every issue. That PR is then the only one to merge.

## 5. Review the whole

When the top layer's code is ready, start one independent reviewer with
`delegate_task` (`role: review`, `isolation: worktree`, `mode: async`). Review
bots see one PR at a time, or may not run at all. Give it the full range
`<base>..<top head>`, the decisions already made, and where to look hardest:
access and data isolation, races, migrations on live data, behaviour with the
feature off, and totals that must agree across layers. It reports and changes
nothing. Use `council` instead if the user asks for it.

Verify each finding in the code, then send real ones to the thread that owns the
layer. After fixes, have the affected flow tried again in the running app.

## 6. Gate

Check on live GitHub, for every PR, at its latest commit:

- open, not a draft, mergeable, correct base, auto-merge off, not in a queue
- required checks green and really run (a bot's green check can mean "skipped")
- no unresolved review threads or requested changes
- its head contains the head of the PR below; the bottom one is up to date with
  the base branch, or a test merge of the top (`git merge-tree`) is clean and
  the new base commits don't touch the same files
- all in one stack, in the right order, with nothing else in it

Until all of it passes, tell the user not to merge any part.

## 7. Hand off

Lead with "ready to merge" or what is missing. Then:

- **How to merge:** the link to the top PR; merging the stack from there lands
  every layer. Say which issues will not close by themselves.
- **What users get**, in plain words, with screenshots of the journey in order,
  desktop and phone, if there is UI. Look at each one first.
- **Effect on existing users:** what changes the moment it goes live, even with
  the feature off, and what needs a switch or a migration.
- **Decisions** you made that the user can still change, and open questions.
- **Not tested**, and any correction to earlier reports.

When there is UI or a visible effect on existing users, show this as one page
with `html_preview` and then `html_render`.

When the user says it is merged: check that the base branch matches the tested
top, that the epic and sub-issues are closed (`file-pr` says when to close them
yourself), and that no PR is left open. Report what is live, what still waits
for a release, and the next step.
