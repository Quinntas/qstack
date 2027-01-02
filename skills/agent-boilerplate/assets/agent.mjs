#!/usr/bin/env node
// The one entry point: `node scripts/agent.mjs <command>`. Made by /agent-boilerplate from qstack.
// The engine in scripts/agent/engine is shared between repositories: change scripts/agent/config.mjs, not the engine.
import { loadConfig, parseArgs, UserError } from './agent/engine/lib.mjs';

const from = (file) => import(`./agent/engine/${file}.mjs`);
const COMMANDS = {
  check: ['one verdict for what you changed: guards, format, lint, types, tests', { values: ['base', 'concurrency', 'timeout'], flags: ['all', 'fix', 'list', 'force'] }, async (c, _, o) => (await from('check')).checkCommand(c, o)],
  up: ['start the app with made-up data, on ports of this checkout', {}, async (c) => (await from('app')).upCommand(c)],
  status: ['what is running, where, and where its log is', {}, async (c) => (await from('app')).statusCommand(c)],
  down: ['stop it', { flags: ['quiet'] }, async (c, _, o) => (o.quiet && !(await from('app')).appState() ? 0 : (await from('app')).downCommand(c))],
  seed: ['add a scenario to the running app; without a name, list them', {}, async (c, names) => (await from('app')).seedCommand(c, names)],
  pages: ['the map of the app; fails when a route is missing from it', {}, async (c) => (await from('app')).pagesCommand(c)],
  shot: ['photograph a page on desktop and phone; --video records it', { values: ['viewport', 'flow', 'as', 'theme', 'name', 'out', 'url'], flags: ['before', 'new', 'video', 'full'] }, async (c, names, o) => (await from('browser')).shotCommand(c, names, o)],
  audit: ['open every page and report layout defects that are new', { values: ['viewport', 'url'], flags: ['write'] }, async (c, names, o) => (await from('browser')).auditCommand(c, names, o)],
  prove: ['run one flow or command on the old code and on yours', { values: ['flow', 'run', 'base', 'viewport', 'as', 'name'], flags: ['compare', 'video'] }, async (c, names, o) => (await from('prove')).proveCommand(c, names, o)],
  add: ['use a picture or recording made by something else as proof', { values: ['screen', 'viewport'], flags: ['before', 'new'] }, async (c, names, o) => (await from('proof')).addCommand(c, names, o)],
  publish: ['upload the proof and print the Markdown for the pull request', { values: ['branch'], flags: ['steps', 'dry-run', 'allow-old'] }, async (c, names, o) => (await from('proof')).publishCommand(c, names, o)],
  rules: ['the ratchet; --write lowers the baseline after a cleanup', { flags: ['write'] }, async (c, _, o) => (await from('rules')).rulesCommand(c, o)],
  secrets: ['look for credentials', { flags: ['staged'] }, async (c, _, o) => (await from('secrets')).secretsCommand(c, o)],
  instructions: ['length, links and skill pointers of what agents read', { flags: ['write'] }, async (c, _, o) => (await from('instructions')).instructionsCommand(c, o)],
  selftest: ['break every rule on purpose and check that it is caught', {}, async (c) => (await from('selftest')).selftestCommand(c)],
  setup: ['prepare a fresh checkout', {}, async (c) => (await from('setup')).setupCommand(c)],
  hook: ['what the pre-commit hook runs', {}, async (c) => (await from('check')).hookCommand(c)],
  gate: ['the pull request check of CI', {}, async (c) => (await from('proof')).gateCommand(c)],
  eval: ['put an agent back where agents failed; only --live runs one, and it costs money', { values: ['case', 'runs', 'ref', 'model', 'max-usd'], flags: ['live'] }, async (c, _, o) => (await from('evals')).evalCommand(c, o)],
  sweep: ['open every page and file an issue for each new defect', { values: ['url'], flags: ['dry-run'] }, async (c, _, o) => (await from('issues')).sweepCommand(c, o)],
  'sweep-proof': ['delete the uploads of pull requests closed long ago', { values: ['days'], flags: ['dry-run'] }, async (c, _, o) => (await from('proof')).sweepProofCommand(c, o)],
};

const [name, ...rest] = process.argv.slice(2);
if (!name || name === '--help' || name === 'help' || rest.includes('--help')) {
  const shown = COMMANDS[name] ? [[name, COMMANDS[name]]] : Object.entries(COMMANDS);
  console.log('Usage: node scripts/agent.mjs <command>\n');
  for (const [key, [what, options]] of shown) {
    console.log(`  ${key.padEnd(13)} ${what}`);
    const names = [...(options.values ?? []).map((value) => `--${value} <…>`), ...(options.flags ?? []).map((flag) => `--${flag}`)];
    if (names.length) console.log(`  ${''.padEnd(13)} ${names.join(' ')}`);
  }
} else if (!COMMANDS[name]) {
  console.error(`No command "${name}". There are: ${Object.keys(COMMANDS).join(', ')}`);
  process.exitCode = 2;
} else {
  try {
    const { _: names, ...options } = parseArgs(rest, COMMANDS[name][1]);
    process.exitCode = await COMMANDS[name][2](await loadConfig(), names, options);
  } catch (error) {
    if (!(error instanceof UserError)) throw error;
    console.error(error.message);
    process.exitCode = 2;
  }
}
