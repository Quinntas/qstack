# The local app and proof

The goal: an agent in a fresh worktree types `up`, gets the real app with made-up data, and looks at what it changed.

## `app` in the config

| Key | What it does |
| --- | --- |
| `env` | Everything the services get. They do not see the shell's variables, so a real key cannot leak in. `passEnv: ['NAME']` lets a harmless one through |
| `before`, `after` | Commands that run before the services start and once they answer: containers, schema, made-up data |
| `services` | `{name, command, cwd, env, ready}`. `ready` is a path that answers once it works, or `false`. `port: false` for a worker |
| `down` | Undoes `before`, such as removing containers |
| `reloads` | `true` when the services pick up edits. Otherwise a picture taken with older code is refused |
| `url` | The service the pages are on, when it is not the first |
| `seed` | `{scenario: command}`. One for each state that is hard to reach: an empty store, a thousand rows, an expired plan |
| `login` | A module beside the config: `export default async ({page, baseURL, user}) => {…}`. Runs once for each user, and `--as <user>` chooses |
| `pages` | `{name, path, what, source, as}`. The map of the app, with the names people use |
| `routeFiles`, `routesWithoutPage` | Makes the map fail when a route is missing from it |
| `playwright` | The folder that has Playwright, if it is not the top one. The qstack browser tools work too |
| `browserArgs`, `context` | Extra options for Chromium and for the browser context |
| `externalUrl` | The app is already running somewhere local. `up` is not used |
| `shotCommand` | For what is not a web page, below |

`{port:web}`, `{url:web}`, `{checkout}` and `{work}` are filled in everywhere. Each checkout has its own ports, so name
containers, volumes and databases with `{checkout}` too. Two agents then work at once.

Get it working in this order: one service, then its data, then the second service. Read `.agent-work/app/<name>.log` when it
does not start.

- **Other companies' services** (payments, mail, models): a small local server that answers what the app needs, or the sandbox
  switch the app already has. It is one more entry in `services`.
- **Time and chance:** seed with fixed dates and a fixed random seed, or pictures differ for no reason.
- **Slow starts** change how agents work. If `up` takes more than a minute, find out why.

## By kind of project

**Web app.** As above. Name the pages people see first and the ones that break most. `viewports: ['desktop', 'mobile']` unless
only one is used.

**API without screens.** `services` and `seed`, with `pages` empty and `proof.visible` empty. Proof is
`prove --run "<command>"`, where the command starts what it needs, calls it and prints the answer.

**CLI or library.** Tier `core`. `prove --run "node dist/cli.js list"` runs it on the old code and on yours.

**Browser game or canvas.** Give the game a way to reach a state without playing to it: `?scene=boss&seed=1`, or
`window.__game.jump('boss')` in development only. Wait in flows for a state the game reports, never for a time. WebGL may
need `browserArgs: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']`. Clips of a moving game are large, so set
`proof: {clip: {seconds: 8, bytes: 4_000_000}}`.

**Native app, engine or terminal.** `shotCommand: 'tools/shot {name} {viewport} {file}'` writes one PNG. It must use a build
or window of its own and never the user's desktop. For a picture or recording made by another tool, such as a simulator:
`add <file> --screen <name> [--before]`. It goes through the same trimming and publishing.

**No way to run it here** (a mod that needs a game somebody owns, hardware): say so in the instructions, prove what you can
with `prove --run`, and ask the user for the recording that `add` takes.

## Proof

```
node scripts/agent.mjs prove cart --flow flow.mjs --video    a bug: fails on the old code, passes on yours
node scripts/agent.mjs shot cart --before                    a change of looks: before you edit
node scripts/agent.mjs shot cart                             and after
node scripts/agent.mjs shot wizard --new --video             a screen that did not exist
node scripts/agent.mjs prove --run "npm run report"          what a command prints, before and after
node scripts/agent.mjs publish                               uploads, and prints the Markdown for the pull request
```

- A flow throws when the behaviour is wrong. `prove` refuses a flow that also passes on the old code: it does not show the bug.
- Clips need `ffmpeg` on PATH. The still parts are cut, the limit is 12 seconds and 1.5 MB, and there is an MP4 and a GIF,
  because GitHub does not play a linked video. Without `ffmpeg` the pictures still work.
- `publish` pushes to `pr-assets/<branch>`, a branch without the code. Its links name a commit, so they never show an old
  picture. They last until `sweep-proof` deletes the branch, 90 days after the pull request closed.
- Everyone who can read the repository sees the pictures, and in a public one that is everyone. Look at each for names, keys
  and real data before publishing.
- The layout lines (`page-overflow`, `touch-target`, `covered`…) are leads. Look at the picture to decide.

Set `proof.visible` to the files that decide what people see: components, styles, templates, texts. Too wide, and people put
the label `no-visual-change` on everything; then the gate means nothing.

The skill `run-<name>` that the scaffold adds is what later agents read. Put in it what you learned while making this work:
the logins, the scenario to choose for each area, and what does not work locally.
