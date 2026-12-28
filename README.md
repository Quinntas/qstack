# qstack

12 skills for Codex, Claude Code and Google Antigravity. Use them to work through a product decision, build an interface, diagnose a visual regression, or take a change through GitHub review.

[Install](#install) · [Skill guide](#skill-guide) · [Examples](#examples) · [Requirements](#requirements) · [Credits](#credits)

## Install

Copy one of the prompts below into your agent, or run the [terminal commands](#from-a-terminal) yourself. The installer keeps existing skills with the same name. It installs the browser tools for the UI skills by default.

### Paste into Codex

```text
Install all 12 skills from https://github.com/Quinntas/qstack for my user account. Clone the repository into a fresh temporary directory, inspect install.mjs, then run node install.mjs codex from the clone. Preserve existing skills. Verify each ~/.agents/skills/<name>/SKILL.md against the repository list and run node ~/.agents/skills/fix-ui/scripts/ui.mjs --help using the expanded home path. Report installed and skipped skills and any setup failures. Do not run any PR or merge workflows.
```

### Paste into Claude Code

```text
Install all 12 skills from https://github.com/Quinntas/qstack for my user account. Clone the repository into a fresh temporary directory, inspect install.mjs, then run node install.mjs claude from the clone. Preserve existing skills. Verify each ~/.claude/skills/<name>/SKILL.md against the repository list and run node ~/.claude/skills/fix-ui/scripts/ui.mjs --help using the expanded home path. Use CLAUDE_CONFIG_DIR in place of ~/.claude if set. Report installed and skipped skills and any setup failures. Do not run any PR or merge workflows.
```

### Paste into Antigravity

```text
Install all 12 skills from https://github.com/Quinntas/qstack for my user account. Clone the repository into a fresh temporary directory, inspect install.mjs, then run node install.mjs antigravity from the clone. Preserve existing skills. Verify each ~/.gemini/config/skills/<name>/SKILL.md against the repository list and run node ~/.gemini/config/skills/fix-ui/scripts/ui.mjs --help using the expanded home path. Report installed and skipped skills and any setup failures. Do not run any PR or merge workflows.
```

The [personal skills directory](https://antigravity.google/docs/skills/) works across Antigravity App, CLI and IDE. In a fresh CLI session, run `/skills` to check which skills loaded. In the IDE, open **Customizations** in the agent panel.

### From a terminal

Use Git, Node.js 20+ and npm. Run one block in a directory where you can create a new `qstack` folder. These commands work in PowerShell and Bash.

**Codex**

```sh
git clone https://github.com/Quinntas/qstack.git
node qstack/install.mjs codex
```

**Claude Code**

```sh
git clone https://github.com/Quinntas/qstack.git
node qstack/install.mjs claude
```

**Google Antigravity**

```sh
git clone https://github.com/Quinntas/qstack.git
node qstack/install.mjs antigravity
```

**Codex and Claude Code**

```sh
git clone https://github.com/Quinntas/qstack.git
node qstack/install.mjs both
```

**All three agents**

```sh
git clone https://github.com/Quinntas/qstack.git
node qstack/install.mjs all
```

Already cloned the repo? Run only the second line. Append `--skills-only` to skip npm and Chromium. You can run the regular installer later to add the browser tools. Existing skill folders stay untouched, so compare them with the repository before replacing any local customizations.

| Agent | User directory | Try it in a new session |
| --- | --- | --- |
| [Codex](https://developers.openai.com/codex/skills/) | `~/.agents/skills/` | `$grilling Help me decide which features belong in the first release.` |
| [Claude Code](https://code.claude.com/docs/en/skills) | `~/.claude/skills/` or `$CLAUDE_CONFIG_DIR/skills/` | `/grilling Help me decide which features belong in the first release.` |
| [Google Antigravity](https://antigravity.google/docs/skills/) | `~/.gemini/config/skills/` | `/fix-ui Audit the spacing in the checkout form without editing code.` |

The [installer](install.mjs) copies individual skill folders. It puts the [pinned UI runtime](runtime/package.json) in `tools/ui-proof` beside each agent's `skills` directory. It uses npm with lifecycle scripts disabled and runs Playwright's Chromium installer. It leaves your application dependencies alone.

## Skill guide

Use `$name` in Codex or `/name` in Claude Code and Antigravity. Each name below links to the instructions your agent reads.

### Decisions and research

| Skill | What it does | When to use it |
| --- | --- | --- |
| [grilling](skills/grilling/SKILL.md) | Maps decisions and their dependencies. Asks the questions you can answer together, recommends answers, and waits before moving to dependent choices. | Stress-test a feature, architecture or product direction before implementation. |
| [grill-me](skills/grill-me/SKILL.md) | Explicit shortcut that hands off to `grilling` through the host's Skill tool. | Start the interview in a supporting host. Invoke `grilling` directly if the shortcut is unavailable. |
| [find-docs](skills/find-docs/SKILL.md) | Looks up current library documentation, examples and API behavior through Context7. | Check a version-specific migration, configuration or API before coding. |

### Design and UI

| Skill | What it does | When to use it |
| --- | --- | --- |
| [design-system](skills/design-system/SKILL.md) | Extracts, extends or creates a design system around users, tasks and constraints. Connects brand decisions, semantic tokens, component behavior and representative states. | Establish a visual language or reconcile styling across an existing app. |
| [create-ui](skills/create-ui/SKILL.md) | Builds a screen or flow around a specific role and task. Reuses project patterns and checks responsive behavior, loading, errors and recovery. | Implement a new workflow or redesign a substantial surface. |
| [fix-ui](skills/fix-ui/SKILL.md) | Reproduces a reported issue, measures the cause and verifies the repair. Supports read-only audits, visual refinement and targeted fixes. | Investigate touching hover backgrounds, clipping, drifting alignment or a list that jumps on return. |

### GitHub and review

> [!IMPORTANT]
> **Choose the merge boundary deliberately.** `full-stop` can push commits and change PR state but leaves the merge to you. `full-send` explicitly requests a merge once its checks pass. Both may rebase and force-push the task branch with a lease. Review their instructions before invoking them.

| Skill | What it does | When to use it |
| --- | --- | --- |
| [file-pr](skills/file-pr/SKILL.md) | Reviews the diff, checks for an existing PR, writes a concise title and description with verification evidence, and links relevant issues. | Publish a finished branch for review. |
| [babysit-pr](skills/babysit-pr/SKILL.md) | Watches CI and reviews, checks findings against the code, handles real failures and reports readiness. Merging requires an explicit request. | Follow an open PR until checks and review are settled. |
| [full-stop](skills/full-stop/SKILL.md) | Implements, verifies, pushes, opens a PR and handles review. Disables auto-merge and removes the PR from the merge queue. Marks disputed work as draft while revising it. | Take a change to a reviewed, unmerged PR. |
| [full-send](skills/full-send/SKILL.md) | Takes a change through implementation, verification, PR review and merge once its merge criteria are met. | Delegate the entire delivery of a clearly scoped change, including merging. |
| [council](skills/council/SKILL.md) | Requests independent reviews from four named models, validates findings and repeats review rounds after fixes. Can record scores in the PR description. | Get multiple perspectives on a consequential change with a compatible multi-model host. |
| [epic](skills/epic/SKILL.md) | Coordinates T3 Code threads and worktrees for GitHub sub-issues, orders dependencies and stacks the PRs for a single handoff. Defaults to leaving the stack unmerged. | Deliver a multi-issue feature in T3 Code. |

## Examples

**Build for two different roles.** The first request defines the rules. The second applies them to a real task.

```text
$design-system Define the system for our store app. Sales staff work on phones at the counter. Managers compare weekly performance on desktop. Keep our existing brand and document the different density and navigation needs.
```

```text
$create-ui Build the freight calculator using our design system. Sales staff need to quote delivery from chat and from the counter. Only managers can change company defaults.
```

**Investigate a defect without editing code.** This example uses Claude Code syntax.

```text
/fix-ui Audit only. The message actions look separated until I hover over them. Measure the visible gap at rest and on hover, inspect both controls, and show the affected widths before recommending a fix.
```

**Keep the merge decision.**

```text
/full-stop Fix the duplicate empty state on the orders page. Verify the first load and a return visit, open the PR, handle review and leave it ready for me to merge.
```

## Requirements

- **UI checks** use Playwright, layout-guards, axe-core, Impeccable and Google DESIGN.md. See the [verification guide](skills/fix-ui/references/verify.md) for scoped scans, numbered overlays, state comparisons and authenticated tests. Review findings and captured images together. A clean scan alone cannot establish usability.
- **Documentation lookup** uses `npx ctx7@latest` and network access. Keep credentials and private code out of lookup queries.
- **GitHub work** requires the relevant repository permissions and GitHub tools or an authenticated `gh` CLI. Outside T3 Code the bundled [PR watcher](skills/babysit-pr/scripts/pr-wait) uses Python 3.10+ with `fcntl` on Linux, macOS or WSL. Its default ready condition expects a Greptile or Macroscope review. Use `--until green` for CI alone.
- **Host capabilities** vary. `epic` requires T3 Code's thread and stack tools. `council` requires delegation and access to its named models. `grilling` requests a subagent for fact finding. Some PR workflows reference a separate `leaving-pr-comments` helper which is outside this collection. Installing skills does not provision accounts, models or host tools.

## Credits

- The PR workflows and council draw on [Theo Browne's tstack](https://github.com/t3dotgg/tstack). [MIT notice](notices/tstack.txt)
- The interview skills come from [Matt Pocock's skills](https://github.com/mattpocock/skills). [MIT notice](notices/mattpocock-skills.txt)
- Documentation lookup comes from [Upstash Context7](https://github.com/upstash/context7). [MIT notice](notices/context7.txt)
- The UI skills draw on [Impeccable](https://github.com/pbakaus/impeccable), [Jakub Krehel's skills](https://github.com/jakubkrehel/skills), [Damir Sokolovsky's Unslop](https://github.com/heydamir/unslop) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)) and [Google DESIGN.md](https://github.com/google-labs-code/design.md). The [refinement guide](skills/fix-ui/references/refine.md) adapts the visual critique to each product's own conventions.
