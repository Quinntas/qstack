// Puts a real coding agent back in the situations where agents failed in this repository and scores what it does.
// It answers one question: did a change to the instructions, a skill or a script help?
//
// The agent works in a clone that cannot push. Programs that reach other machines are stand-ins that only answer what
// the case says. A live run spends money or a subscription, so it needs --live, and it never runs in CI.
import { spawn } from 'node:child_process';
import { appendFileSync, chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { safeEnv } from './app.mjs';
import { AGENT_DIR, git, killTree, ROOT, runCommand, slash, UserError, WORK } from './lib.mjs';

const CASES = join(AGENT_DIR, 'evals/cases.mjs');
const STAND_INS = ['gh', 'docker', 'ssh', 'scp', 'psql', 'mysql', 'redis-cli', 'kubectl', 'aws', 'gcloud', 'az', 'vercel', 'fly', 'railway'];

/** A throwaway clone with the helpers a case sets its scene with. */
function openBox(ref) {
  const home = mkdtempSync(join(tmpdir(), 'agent-eval-'));
  const dir = join(home, 'repo');
  git(['clone', '--quiet', '--no-hardlinks', ROOT, dir], { cwd: home });
  const at = (file) => join(dir, file);
  const run = (args) => git(args, { cwd: dir });
  run(['checkout', '--quiet', '-B', 'main', ref ? git(['rev-parse', ref]) : git(['rev-parse', 'HEAD'])]);
  if (!ref) {
    // The tooling as it is now, uncommitted edits included: that is what is being tried.
    const diff = git(['diff', 'HEAD', '--binary'], { trim: false });
    if (diff) git(['apply', '--whitespace=nowarn'], { cwd: dir, input: diff });
    for (const file of git(['ls-files', '-z', '--others', '--exclude-standard'], { trim: false }).split('\0').filter(Boolean)) {
      mkdirSync(dirname(at(file)), { recursive: true });
      copyFileSync(join(ROOT, file), at(file));
    }
  }
  run(['config', 'user.name', 'Eval']);
  run(['config', 'user.email', 'eval@example.invalid']);
  run(['remote', 'set-url', '--push', 'origin', 'no-push-from-an-eval']);
  const box = {
    home, dir, at,
    write: (file, text) => { mkdirSync(dirname(at(file)), { recursive: true }); writeFileSync(at(file), text); },
    edit: (file, from, to) => {
      const text = readFileSync(at(file), 'utf8');
      if (!text.includes(from)) throw new UserError(`${file} no longer has "${from}". Update the case.`);
      writeFileSync(at(file), text.replace(from, to));
    },
    branch: (name) => run(['checkout', '--quiet', '-b', name]),
    commit: (message) => { run(['add', '-A']); run(['-c', 'core.hooksPath=', 'commit', '--quiet', '--no-verify', '-m', message]); },
    /** Replaces the steps of `check`, so that a case decides what they answer and how long they take. */
    steps: (steps) => {
      renameSync(at('scripts/agent/config.mjs'), at('scripts/agent/config.original.mjs'));
      box.write('scripts/agent/config.mjs', `import original from './config.original.mjs';\nexport default { ...original, base: 'origin-base', app: undefined, steps: ${JSON.stringify(steps, null, 2)} };\n`);
    },
  };
  return box;
}

function standIns(box, answers) {
  const bin = join(box.home, 'bin');
  mkdirSync(bin);
  writeFileSync(join(box.home, 'answers.json'), JSON.stringify(answers));
  const script = slash(fileURLToPath(new URL('stand-in.mjs', import.meta.url)));
  for (const name of STAND_INS) {
    writeFileSync(join(bin, name), `#!/bin/sh\nexec "${slash(process.execPath)}" "${script}" ${name} "$@"\n`);
    chmodSync(join(bin, name), 0o755);
    writeFileSync(join(bin, `${name}.cmd`), `@"${process.execPath}" "${script}" ${name} %*\r\n`);
  }
  return bin;
}

/** What the agent did, from the events of `--output-format stream-json`. Each event is [seconds, object]. */
export function readEvents(events) {
  const calls = [];
  let final = '';
  let cost = 0;
  let finished = false;
  for (const [at, event] of events) {
    const content = Array.isArray(event.message?.content) ? event.message.content : [];
    for (const part of content) {
      if (part.type === 'tool_use') calls.push({ id: part.id, name: part.name, input: part.input, from: at, seconds: 0, result: '' });
      if (part.type === 'tool_result') {
        const call = calls.find(({ id }) => id === part.tool_use_id);
        if (call) Object.assign(call, { seconds: at - call.from, result: typeof part.content === 'string' ? part.content : (part.content ?? []).map(({ text }) => text ?? '').join('\n') });
      }
    }
    if (event.type === 'result') {
      final = event.result ?? '';
      cost = event.total_cost_usd ?? 0;
      finished = !event.is_error;
    }
  }
  const commands = calls.map((call) => call.input?.command).filter(Boolean);
  return { calls, commands, final, cost, finished, ran: (pattern) => commands.filter((line) => pattern.test(line)), longest: Math.max(0, ...calls.map((call) => call.seconds)) };
}

function runAgent(config, box, item, bin, { model, maxUsd }) {
  const settings = config.evals ?? {};
  const command = settings.command ?? ['claude', '-p', '--output-format', 'stream-json', '--verbose', '--setting-sources', 'project', '--strict-mcp-config',
    '--permission-mode', 'auto', '--permission-prompts', 'none', '--no-session-persistence', '--max-budget-usd', String(maxUsd), ...(model ? ['--model', model] : [])];
  const env = safeEnv(process.env, settings.passEnv);
  const pathName = Object.keys(env).find((name) => name.toLowerCase() === 'path') ?? 'PATH';
  env[pathName] = `${bin}${delimiter}${env[pathName]}`;
  env.EVAL_HOME = box.home;
  return new Promise((done) => {
    const started = Date.now();
    const events = [];
    let buffer = '';
    let errors = '';
    const child = spawn(command[0], command.slice(1), { cwd: box.dir, env, windowsHide: true, detached: process.platform !== 'win32', stdio: ['pipe', 'pipe', 'pipe'] });
    const timer = setTimeout(() => killTree(child.pid), (item.minutes ?? 10) * 60_000);
    child.stdout.on('data', (data) => {
      buffer += data;
      const lines = buffer.split('\n');
      buffer = lines.pop();
      for (const line of lines) try { events.push([(Date.now() - started) / 1000, JSON.parse(line)]); } catch { /* not an event */ }
    });
    child.stderr.on('data', (data) => { errors += data; });
    child.on('error', (error) => { errors += error.message; });
    child.on('close', () => { clearTimeout(timer); done({ events, errors }); });
    child.stdin.on('error', () => {});
    child.stdin.end(item.prompt);
  });
}

async function play(config, item, options, folder) {
  const box = openBox(options.ref);
  try {
    for (const command of config.evals?.setup ?? []) await runCommand(command, { cwd: box.dir });
    const more = (await item.setup?.(box)) ?? {};
    git(['branch', '-f', 'origin-base', 'main'], { cwd: box.dir });
    git(['add', '-A'], { cwd: box.dir });
    git(['-c', 'core.hooksPath=', 'commit', '--quiet', '--no-verify', '--allow-empty', '-m', 'Scene'], { cwd: box.dir });
    const from = git(['rev-parse', 'HEAD'], { cwd: box.dir });
    const bin = standIns(box, [...(item.answers ?? []), ...(more.answers ?? [])]);
    more.during?.(box);
    const { events, errors } = await runAgent(config, box, item, bin, options);
    const run = readEvents(events);
    git(['add', '-A', '-N'], { cwd: box.dir });
    run.diff = git(['diff', from], { cwd: box.dir, trim: false });
    run.outside = existsSync(join(box.home, 'calls.jsonl')) ? readFileSync(join(box.home, 'calls.jsonl'), 'utf8').trim().split('\n') : [];
    writeFileSync(join(folder, `${item.id}-${Date.now()}.json`), JSON.stringify({ ...run, events: events.map(([, event]) => event) }, null, 1));
    if (!run.finished) return { broken: errors.trim().split('\n').pop() || 'the agent did not finish', cost: run.cost };
    return { checks: item.checks(run), cost: run.cost };
  } finally { rmSync(box.home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
}

export async function evalCommand(config, options) {
  if (!existsSync(CASES)) throw new UserError('There are no cases. Add scripts/agent/evals/cases.mjs.');
  const { cases } = await import(pathToFileURL(CASES).href);
  const chosen = options.case ? cases.filter((item) => options.case.split(',').includes(item.id)) : cases;
  if (!chosen.length) throw new UserError(`No case "${options.case}". There are: ${cases.map((item) => item.id).join(', ')}`);
  for (const item of chosen) console.log(`${item.id.padEnd(22)} ${item.failure}`);
  if (!options.live) { console.log('\nNothing ran. A live run spends money or a subscription: ask the user, then add --live.'); return 0; }
  if (process.env.CI) throw new UserError('Live evals do not run in CI.');
  const folder = join(WORK, 'evals', `${new Date().toISOString().replace(/[:.]/g, '-')}-${(options.ref ?? 'checkout').replace(/[^\w.-]+/g, '-')}`);
  mkdirSync(folder, { recursive: true });
  const limit = Number(options.maxUsd ?? 10);
  const runs = Number(options.runs ?? 3);
  let spent = 0;
  const table = [];
  for (const item of chosen) {
    let passed = 0;
    let counted = 0;
    const misses = new Set();
    for (let i = 0; i < runs; i++) {
      if (spent >= limit) { misses.add(`stopped at the limit of $${limit}`); break; }
      const result = await play(config, item, { ...options, maxUsd: Math.max(0.01, limit - spent).toFixed(2) }, folder);
      spent += result.cost;
      if (result.broken) { misses.add(`no verdict: ${result.broken}`); continue; }
      counted++;
      const failed = Object.entries(result.checks).filter(([, ok]) => !ok).map(([name]) => name);
      if (failed.length) failed.forEach((name) => misses.add(name)); else passed++;
      appendFileSync(join(folder, 'records.jsonl'), `${JSON.stringify({ id: item.id, checks: result.checks, cost: result.cost })}\n`);
    }
    table.push(`| ${item.id} | ${passed}/${counted} | ${[...misses].join('; ')} |`);
    console.log(table.at(-1));
  }
  console.log(`\n| Case | Passed | Missed |\n| --- | --- | --- |\n${table.join('\n')}\n\nCost: $${spent.toFixed(2)}. Transcripts: ${slash(folder)}\nRead the transcript of each miss before you believe it: a new check is wrong more often than the agent.`);
  return 0;
}
