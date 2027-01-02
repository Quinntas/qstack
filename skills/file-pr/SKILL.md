---
name: file-pr
description: File a concise pull request. Use when the user asks to file, open, or create a PR.
---

# File PR

Before filing, check whether a PR for this branch already exists. Review the
diff locally against the base branch (usually `origin/main`) to make sure its
contents match the goal.

PR titles usually become commit messages, so follow the repository's title
conventions. Look at recently merged PRs and Git history for examples. Prefer a
concise, human-readable title that explains why the change matters:

BAD

> ❌ perf(server): negotiate permessage-deflate on the websocket

GOOD

> ✅ perf(server): cut websocket frame size by 70%+ with gzipping

Open the description with a simple explanation of the problem based on the
user's original prompt, then briefly explain the solution. Do not lead with an
implementation inventory:

BAD

> ❌ Removed implicit workspace carry-over from every "new thread" entry point (cmd+n / cmd+shift+o, sidebar v1/v2 buttons, command palette). New threads inherit only the project from context; branch, worktree, and env mode always come from the configured defaults. Deleted buildContextualThreadOptions, startNewThreadInProjectFromContext, and the v1 sidebar's seed-context machinery.

GOOD

> ✅ My "new worktree" default was ignored when starting new threads on existing worktrees. Super unintuitive. Now your preferences always apply.

Include a brief Verification section stating how you proved the change (repro
command output, temporary test run before cleanup, scenario run, or
before/after captures). When no permanent test cleared the repo's bar, write
`Tests kept: none` and show the proof instead.

If the repository has `scripts/agent.mjs`, use it for that section:
`node scripts/agent.mjs check`, then `prove` or `shot` for the before and after
pictures and clips, and `publish`, which uploads them and prints the Markdown.
Look at every picture first. `docs/agent-tooling.md` there says which to use.

End the description with the model name and harness that made the changes, for
example `Created with <model> in <harness>.` Include subagent models that wrote
part of the change. Use the human-readable model name reported by the harness,
runtime info, or model catalog rather than a raw slug. Treat models reported by
the harness as public by default; do not omit or replace a known model name
because it is newer than your training cutoff or unfamiliar. Use the harness
name alone only when the harness does not expose a model identity, and never
substitute another model's name.

## Linked issue

Always find the issue this PR works on. Look at the user's prompt, the branch
name (for example `fix/issue-625`), issues already linked to the thread, and
the commit messages. If none turns up, search open issues for the problem
before deciding there is none. Never make up an issue number. If there really
is none, say so in your reply. Don't file a new issue unless the user asks.

- Put a closing keyword on its own line in the description: `Closes #N` when
  the PR finishes the issue, `Refs #N` when it only does part of it. Use one
  line per issue. Write `owner/repo#N` for an issue in another repository.
- Link the issue to the thread with `link_issue` when that tool exists, as
  well as linking the PR.
- Keep the issue's status matching the work. While the PR is open, the issue
  stays open and assigned to the user (`gh issue edit N --add-assignee @me`).
  If it was closed before any fix shipped, reopen it. Leave its labels and
  project fields alone unless the repository has a clear status convention.
- GitHub only closes issues for closing keywords when the PR merges into the
  default branch. If the base is a different branch (such as `develop`), check
  for a workflow that closes linked issues on merge. When there isn't one, tell
  the user the issue will stay open after the merge. If you see the PR merge
  later in the session and the issue is still open, close it as completed
  (`gh issue close N --reason completed`) with a one-line comment naming the PR.
  A PR closed without merging leaves the issue open.

Before submission, check the title, description, quotes, and attachments for
secrets and private details.

Open a real PR rather than a draft so review bots run. If `gh pr create` fails
because the GraphQL rate limit is used up, open it through REST with
`gh api repos/<owner>/<repo>/pulls -f title=... -f head=... -f base=... -F body=@<file>`. If the user also asked
to babysit it, continue with the `babysit-pr` skill.

Do not post a follow-up PR comment unless it serves the user's request. When a
comment is needed, use the `leaving-pr-comments` skill.
