# GitHub

| Workflow | Runs on | Tier |
| --- | --- | --- |
| `check.yml` | pull requests and pushes to the main branch. The job `Check` | all |
| `pull-request-rules.yml` | also when the description or a label changes. The job `Proof and baseline` | all |
| `proof-cleanup.yml` | once a week. Deletes uploads of pull requests closed 90 days ago | `runnable` |
| `sweep.yml` | once a week. Opens every page and files an issue for each new defect | `factory` |

**If the repository has CI already**, do not add a second run of the same tests. Add a step with `node scripts/agent.mjs
selftest` and one with `node scripts/agent.mjs rules` to the existing job, delete `check.yml`, and keep
`pull-request-rules.yml`.

Check in `check.yml` that the packages are installed the way the repository does it, that the versions match, and that what
the steps need is there. Third-party actions stay pinned to a full commit, permissions at the least that works, and no secret
in a job that runs code of a pull request.

Both gates compare the pull request with its base branch, so `actions/checkout` needs `fetch-depth: 0`.

**Labels.** Create them when the user wants the gates, since each is a person's decision:

```sh
gh label create no-visual-change --description "Visible files changed, and it looks the same"
gh label create allow-baseline-growth --description "A person accepted new uses of a banned pattern"
```

An agent never puts these on its own pull request. It says why one is needed and lets the user decide.

**Branch protection** is the user's decision. Name the two jobs to require, `Check` and `Proof and baseline`, and say that
until then nothing stops a merge.

**The sweep** is worth keeping only while people act on its issues. It files each defect once and does not open it again when
somebody closed it as "not planned". Run it with `--dry-run` first. If most of its issues are noise, fix the layout defects it
repeats, or remove it.

**No GitHub?** Install with `--no-ci`. The hook and `check` still work, and `publish` needs a GitHub remote.
