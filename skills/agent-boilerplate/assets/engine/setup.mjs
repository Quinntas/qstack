// Prepares a fresh checkout: dependencies and git hooks. A marker in .agent-work says when it is safe to start, so that
// nobody runs tests, or a second install, on top of a half-finished one.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { alive, ROOT, runCommand, tryGit, WORK } from './lib.mjs';

const marker = (name) => join(WORK, `setup-${name}`);

/** 'running', 'done', 'failed' or null. A marker whose process died counts as failed. */
export function setupState() {
  if (existsSync(marker('running'))) return alive(Number(readFileSync(marker('running'), 'utf8'))) ? 'running' : 'failed';
  return ['done', 'failed'].find((name) => existsSync(marker(name))) ?? null;
}

const pause = (ms) => new Promise((done) => { setTimeout(done, ms); });

export async function setupCommand(config) {
  if (setupState() === 'running') {
    console.error('Setup is already running here. Wait until .agent-work/setup-done appears.');
    return 1;
  }
  mkdirSync(WORK, { recursive: true });
  for (const name of ['done', 'failed']) rmSync(marker(name), { force: true });
  writeFileSync(marker('running'), String(process.pid));
  const finish = (name, text) => { writeFileSync(marker(name), text); rmSync(marker('running'), { force: true }); };
  for (const command of config.setup ?? []) {
    console.log(`$ ${command}`);
    const { code, output } = await runCommand(command, { echo: true });
    if (code) {
      finish('failed', `${command}\n${output.slice(-4000)}`);
      console.error(`Setup failed at: ${command}`);
      return 1;
    }
  }
  if (existsSync(join(ROOT, '.githooks'))) {
    // Every worktree shares one .git/config, and git fails at once when another setup holds its lock.
    for (let attempt = 0; tryGit(['config', 'core.hooksPath', '.githooks']) === null; attempt++) {
      if (attempt === 20) { finish('failed', 'could not write core.hooksPath'); console.error('Could not install the git hooks.'); return 1; }
      await pause(100 + Math.random() * 200);
    }
  }
  finish('done', new Date().toISOString());
  console.log('Ready.');
  return 0;
}
