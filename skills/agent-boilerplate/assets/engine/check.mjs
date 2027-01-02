// One verdict for the files you changed: the engine's guards and the steps of the config, side by side.
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { cpus, freemem } from 'node:os';
import { join, relative } from 'node:path';
import { changedFiles, git, matches, quote, readJson, repoFiles, ROOT, runCommand, sha, slash, WORK } from './lib.mjs';
import { visibleChanges } from './proof.mjs';

const CACHE = join(WORK, 'cache/check.json');
// cmd.exe stops at 8,191 characters, so a long list of files is split.
const BATCH = 40;
const SELF = `"${process.execPath}" scripts/agent.mjs`;

export function planSteps(config, files, present, { fix = false } = {}) {
  const steps = [];
  const skipped = [];
  for (const step of config.steps) {
    const hit = (step.when ? files.filter((file) => matches(file, step.when)) : files);
    if (!hit.length) continue;
    if (step.manual) { if (!fix) skipped.push(step); continue; }
    const command = fix ? step.fix : step.run;
    if (!command) continue;
    const existing = hit.filter((file) => present.has(file));
    if (command.includes('{files}')) {
      if (!existing.length) continue;
      const commands = [];
      for (let i = 0; i < existing.length; i += BATCH) {
        commands.push(command.replaceAll('{files}', existing.slice(i, i + BATCH).map(quote).join(' ')));
      }
      steps.push({ id: step.id, commands, env: step.env, alone: step.alone });
    } else steps.push({ id: step.id, commands: [command], env: step.env, alone: step.alone });
  }
  return { steps, skipped };
}

const ESCAPE = String.fromCharCode(27);
const plain = (text) => text.replace(new RegExp(`${ESCAPE}\\[[0-9;]*[A-Za-z]`, 'g'), '').replaceAll('\r', '');

// The name of a failing test, as the common runners print it.
const FAILED = [
  /^\(fail\) (.+?)(?: \[[\d.]+ ?m?s\])?$/, // bun test
  /^\s*(?:×|✕|✖) (.+?)(?: \(?[\d.]+ ?m?s\)?)?$/, // vitest, jest, node --test
  /^not ok \d+ - (.+)$/, // TAP
  /^FAILED (\S+::\S+)/, // pytest
  /^(?:FAIL|ERROR): (\w+ \(.+\))$/, // unittest
  /^--- FAIL: (\S+)/, // go test
  /^\s+Failed (.+?) \[[\d.<]+ ?m?s\]$/, // dotnet test
  /^\s+\d+\) (\[.+?\] › .+?)(?: ─+)?$/, // playwright
];
export function failingTests(output) {
  const names = plain(output).split('\n').flatMap((line) => {
    const found = FAILED.map((pattern) => line.match(pattern)).find(Boolean);
    return found && !/^failing tests:?$/i.test(found[1]) ? [found[1].trim()] : [];
  });
  return [...new Set(names)];
}

const DIAGNOSTIC = /\berror\b|\bfail(?:ed|ure)?\b|\(fail\)|✖|✕|×|Traceback|Exception|^not ok/i;
/** The part of a long output worth reading: from just before the first error. */
export function excerpt(output, size = 40) {
  const lines = plain(output).trimEnd().split('\n');
  if (lines.length <= size) return lines.join('\n');
  const first = lines.findIndex((line) => DIAGNOSTIC.test(line) && !/\b0 (?:errors?|fail)/i.test(line));
  const start = first < 0 ? lines.length - size : Math.min(Math.max(0, first - 3), lines.length - size);
  return [start && `... ${start} lines above`, ...lines.slice(start, start + size),
    start + size < lines.length && `... ${lines.length - start - size} lines below`].filter(Boolean).join('\n');
}

async function runStep(step, timeoutMs) {
  const started = Date.now();
  let output = '';
  let outcome = 'pass';
  for (const command of step.commands) {
    output += `$ ${command.length > 300 ? `${command.slice(0, 300)} …` : command}\n`;
    const result = await runCommand(command, { timeoutMs, env: { CI: 'true', NO_COLOR: '1', FORCE_COLOR: '0', ...step.env } });
    output += result.output;
    if (result.code !== 0) { outcome = result.timedOut ? 'TIMEOUT' : 'FAIL'; break; }
  }
  const log = join(WORK, 'logs', `${step.id.replace(/[^\w.-]+/g, '-')}.log`);
  mkdirSync(join(WORK, 'logs'), { recursive: true });
  writeFileSync(log, plain(output));
  return { outcome, output, seconds: (Date.now() - started) / 1000, log: slash(relative(ROOT, log)) };
}

async function runSteps(steps, { concurrency, timeoutMs }) {
  const results = new Map();
  const run = async (step) => {
    const result = await runStep(step, timeoutMs);
    results.set(step.id, result);
    if (result.outcome === 'pass') return;
    const failed = failingTests(result.output);
    console.log([`\n── ${step.id}: ${result.outcome} (${result.seconds.toFixed(1)}s)`,
      failed.length && `${failed.length} failing test(s):\n${failed.map((name) => `  ✗ ${name}`).join('\n')}\n`,
      excerpt(result.output), `Whole output: ${result.log}`].filter(Boolean).join('\n'));
  };
  const together = steps.filter((step) => !step.alone);
  await Promise.all(Array.from({ length: Math.max(1, concurrency) }, async () => {
    while (together.length) await run(together.shift());
  }));
  for (const step of steps.filter((step) => step.alone)) await run(step);
  return results;
}

const defaultConcurrency = () => Math.max(1, Math.min(Math.floor(cpus().length / 2), Math.floor(freemem() / 3 / 1024 ** 3)));

export async function checkCommand(config, options) {
  const base = options.base ?? config.base;
  const everything = Boolean(options.all);
  const files = everything ? repoFiles() : changedFiles(base).files;
  const present = new Set(files.filter((file) => statSync(join(ROOT, file), { throwIfNoEntry: false })?.isFile()));
  console.log(everything ? `Checking all ${files.length} files.` : `Base: ${base}. ${files.length} changed file(s).`);
  if (!files.length) return 0;

  if (options.fix) {
    for (const step of planSteps(config, files, present, { fix: true }).steps) {
      for (const command of step.commands) await runCommand(command, { echo: true });
    }
  }
  const { steps: own, skipped } = planSteps(config, files, present);
  const steps = [
    { id: 'secrets', commands: [`${SELF} secrets`] },
    { id: 'rules', commands: [`${SELF} rules`] },
    { id: 'instructions', commands: [`${SELF} instructions`] },
    ...(config.app?.routeFiles ? [{ id: 'pages', commands: [`${SELF} pages`] }] : []),
    ...own,
  ];
  if (options.list) {
    for (const step of steps) for (const command of step.commands) console.log(`  [${step.id}] ${command}`);
    for (const step of skipped) console.log(`  [${step.id}] NOT RUN HERE: ${step.manual}`);
    return 0;
  }

  const notes = [
    ...skipped.map((step) => `NOT RUN: ${step.id}. ${step.why ?? ''} Run it, or say in your answer and in the PR that it did not run:\n  ${step.manual}`),
    ...(!everything && visibleChanges(config, files).length
      ? [`PROOF NEEDED: this change touches what people see. Capture it and run \`node scripts/agent.mjs publish\` (see the PR template).`] : []),
  ];
  // The content of every changed file and of the config: the same work is not checked twice.
  const key = sha([everything, base, everything ? '' : changedFiles(base).base, readFileSync(join(ROOT, 'scripts/agent/config.mjs')),
    ...files.map((file) => `${file} ${present.has(file) ? sha(readFileSync(join(ROOT, file))) : 'deleted'}`)].join('\n'));
  const last = readJson(CACHE, null);
  if (last?.key === key && !options.force && !process.env.CI) {
    console.log([`Nothing changed since the run that passed at ${last.at}. Use --force to run again.`, ...last.summary, ...notes].join('\n'));
    return 0;
  }

  const results = await runSteps(steps, {
    concurrency: Number(options.concurrency ?? defaultConcurrency()), timeoutMs: Number(options.timeout ?? 20) * 60_000,
  });
  const failed = [...results.values()].some((result) => result.outcome !== 'pass');
  const summary = steps.map(({ id }) => `  ${results.get(id).outcome.padEnd(8)}${id.padEnd(20)}${results.get(id).seconds.toFixed(1)}s`);
  console.log([`\n${failed ? 'FAILED' : 'PASSED'}`, ...summary, ...notes].join('\n'));
  if (!failed) {
    mkdirSync(join(WORK, 'cache'), { recursive: true });
    writeFileSync(CACHE, JSON.stringify({ key, at: new Date().toISOString(), summary }));
  }
  return failed ? 1 : 0;
}

/** The pre-commit hook: only what takes a second. */
export async function hookCommand(config) {
  const { secretsCommand } = await import('./secrets.mjs');
  const { rulesCommand } = await import('./rules.mjs');
  if (await secretsCommand(config, { staged: true })) return 1;
  if (await rulesCommand(config)) return 1;
  const staged = git(['diff', '--cached', '--name-only', '-z', '--diff-filter=ACMR'], { trim: false }).split('\0')
    .filter((file) => file && existsSync(join(ROOT, file)));
  const hooked = { ...config, steps: config.steps.filter((step) => step.hook) };
  for (const step of planSteps(hooked, staged, new Set(staged)).steps) {
    for (const command of step.commands) {
      const { code, output } = await runCommand(command);
      if (code) { console.error(`${step.id} failed:\n${excerpt(output)}\nFix it with: node scripts/agent.mjs check --fix`); return 1; }
    }
  }
  return 0;
}
