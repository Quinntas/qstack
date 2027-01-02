// Runs the same flow, or the same command, on the commit you started from and on your change. A fix is proved when the
// old code fails and the new code passes: "the tests pass" says nothing about a bug the tests never saw.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { appState, isOld } from './app.mjs';
import { COULD_NOT_LOOK, PAGE_FAILED } from './browser.mjs';
import { git, mergeBase, ROOT, runCommand, tryGit, UserError } from './lib.mjs';
import { PROOF_DIR, safeName } from './proof.mjs';

/** Exit codes: 0 proved, 1 not proved, 2 one side could not be looked at. */
export function verdict(before, after, { compare = false } = {}) {
  if (before === COULD_NOT_LOOK && !compare || after === COULD_NOT_LOOK) return 2;
  if (after !== 0) return 1;
  return compare || before !== 0 ? 0 : 1;
}

export async function proveCommand(config, [target], options) {
  if (!target && !options.run) throw new UserError('Usage: node scripts/agent.mjs prove <page> --flow flow.mjs, or prove --run "<command>" --name <what>');
  if (options.flow && !existsSync(options.flow)) throw new UserError(`${options.flow} does not exist.`);
  if (!options.run && !options.flow && !options.compare) throw new UserError('Without --flow there is nothing that can fail on the old code. Write one that throws on the bug, or use --compare for a change that fixes no bug.');
  const name = safeName(options.name ?? target ?? 'command');
  const out = join(PROOF_DIR, name);
  const base = mergeBase(options.base ?? config.base);
  const engine = join(ROOT, 'scripts/agent.mjs');
  const parent = mkdtempSync(join(tmpdir(), 'agent-base-'));
  const baseDir = join(parent, 'base');
  // The old code runs with the engine and the config of this checkout: it may have neither.
  const agent = (root, args) => spawnSync(process.execPath, [engine, ...args], { cwd: root, stdio: 'inherit', windowsHide: true, env: { ...process.env, AGENT_ROOT: root } }).status ?? 2;
  const codes = {};
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const flow = options.flow && join(out, 'flow.mjs');
  if (flow) copyFileSync(options.flow, flow);
  try {
    console.log(`Before is ${base.slice(0, 9)}, in a copy of its own.`);
    git(['worktree', 'add', '--detach', baseDir, base]);
    for (const command of config.setup ?? []) {
      const { code, output } = await runCommand(command, { cwd: baseDir });
      if (code) throw new UserError(`Could not prepare the old code: ${command}\n${output.slice(-2000)}`);
    }
    for (const [side, root] of [['before', baseDir], ['after', ROOT]]) {
      if (options.run) {
        const { code, output } = await runCommand(options.run, { cwd: root });
        codes[side] = code;
        const clean = output.replaceAll('\r', '').replaceAll(root, '.').replaceAll(root.replaceAll('\\', '/'), '.');
        writeFileSync(join(out, `${side}.txt`), `${clean.trimEnd().split('\n').slice(-60).join('\n')}\n(exit code ${code})\n`);
        continue;
      }
      // A running app that was built from older code would pass or fail for the wrong reason.
      const restart = side === 'after' && config.app?.services?.length && isOld(config);
      if (restart) agent(root, ['down']);
      const mine = restart || side === 'before' || (!config.app?.externalUrl && !config.app?.shotCommand && !appState());
      if (mine && config.app?.services?.length && agent(root, ['up'])) { codes[side] = COULD_NOT_LOOK; break; }
      codes[side] = agent(root, ['shot', target, '--name', name, '--out', resolve(PROOF_DIR), ...(side === 'before' ? ['--before'] : []),
        ...(flow ? ['--flow', flow] : []), ...(options.video ? ['--video'] : []), ...(options.as ? ['--as', options.as] : []), ...(options.viewport ? ['--viewport', options.viewport] : [])]);
      if (mine && !restart && config.app?.services?.length) agent(root, ['down']);
    }
  } finally {
    if (existsSync(baseDir)) agent(baseDir, ['down', '--quiet']);
    if (tryGit(['worktree', 'remove', '--force', baseDir]) === null) console.error(`Could not remove the copy of the old code. Run: git worktree remove --force "${baseDir}"`);
    if (existsSync(parent) && !readdirSync(parent).length) rmSync(parent, { recursive: true, force: true });
  }
  if (options.run) writeFileSync(join(out, 'command.json'), JSON.stringify({ command: options.run }));
  const result = verdict(codes.before, codes.after, options);
  const word = { 0: '', [PAGE_FAILED]: 'failed', [COULD_NOT_LOOK]: 'could not be looked at' };
  const say = (code) => (options.run ? `exit code ${code}` : word[code] || 'passed');
  console.log(`\nBefore: ${say(codes.before)}. After: ${say(codes.after)}.`);
  console.log(['PROVED. Look at both sides, then run: node scripts/agent.mjs publish',
    codes.after ? 'NOT PROVED: your change still fails.' : 'NOT PROVED: the old code passes too, so this does not show the bug.',
    'NO VERDICT: one side could not be looked at. Read the lines above.'][result]);
  return result;
}
