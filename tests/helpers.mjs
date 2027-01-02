import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SKILL = resolve(dirname(fileURLToPath(import.meta.url)), '../skills/agent-boilerplate');
export const ENGINE = join(SKILL, 'assets/engine');
const SCAFFOLD = join(SKILL, 'scripts/scaffold.mjs');

/** A throwaway repository with a GitHub address whose pushes land in a local folder. */
export function makeRepo(t, files = {}, { tier = 'core', config } = {}) {
  const home = mkdtempSync(join(tmpdir(), 'qstack-test-'));
  // Stop first: a folder with a running process in it cannot be removed on Windows.
  t.after(async () => {
    if (tier === 'runnable') await agent(['down']);
    rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  });
  const dir = join(home, 'repo');
  const remote = join(home, 'remote.git');
  const git = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const write = (file, text) => { mkdirSync(dirname(join(dir, file)), { recursive: true }); writeFileSync(join(dir, file), text); };
  const read = (file) => readFileSync(join(dir, file), 'utf8');
  mkdirSync(dir);
  execFileSync('git', ['init', '--quiet', '--bare', '-b', 'main', remote], { windowsHide: true });
  git('init', '--quiet', '-b', 'main');
  for (const [key, value] of [['user.name', 'Test'], ['user.email', 'test@example.invalid'], ['core.autocrlf', 'false'],
    [`url.${remote.replaceAll('\\', '/')}.insteadOf`, 'https://github.com/acme/shop']]) git('config', key, value);
  git('remote', 'add', 'origin', 'https://github.com/acme/shop');
  for (const [file, text] of Object.entries(files)) write(file, text);
  const scaffold = (...args) => execFileSync(process.execPath, [SCAFFOLD, ...args], { cwd: dir, encoding: 'utf8', windowsHide: true });
  const agent = (args, { env = {}, input } = {}) => new Promise((done, fail) => {
    const child = spawn(process.execPath, ['scripts/agent.mjs', ...args], { cwd: dir, windowsHide: true, env: { ...process.env, CI: '', ...env } });
    let output = '';
    child.stdout.on('data', (data) => { output += data; });
    child.stderr.on('data', (data) => { output += data; });
    child.on('error', fail).on('close', (code) => done({ code, output }));
    child.stdin.end(input);
  });
  const setConfig = (changes) => write('scripts/agent/config.mjs', `export default ${changes};\n`);
  const installed = tier && scaffold('install', '.', '--tier', tier);
  if (config) setConfig(config);
  const commit = (message) => { git('add', '-A'); git('-c', 'core.hooksPath=', 'commit', '--quiet', '-m', message); };
  /** Fills the placeholders, writes the baseline and pushes main, like a finished setup. */
  const settle = async () => {
    for (const file of git('ls-files', '--others', '--cached', '--', '*.md', '*.yml').split('\n')) write(file, read(file).replaceAll('TODO(agent-boilerplate)', 'Done'));
    await agent(['instructions', '--write']);
    await agent(['rules', '--write']);
    commit('Start');
    git('push', '--quiet', 'origin', 'main');
    git('fetch', '--quiet', 'origin');
  };
  return { home, dir, git, write, read, agent, scaffold, setConfig, installed, commit, settle };
}
