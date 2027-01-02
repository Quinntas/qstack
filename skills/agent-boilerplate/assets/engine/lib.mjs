// Shared by every command of the engine. Node 20+ or Bun, no dependencies.
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
/** The checkout the commands act on. `prove` points a second run at the base commit with AGENT_ROOT. */
export const ROOT = resolve(process.env.AGENT_ROOT || join(here, '../../..'));
export const AGENT_DIR = resolve(here, '..');
/** Everything the commands write. Git ignores it. */
export const WORK = join(ROOT, '.agent-work');

export class UserError extends Error {}

export async function loadConfig(file = join(AGENT_DIR, 'config.mjs')) {
  if (!existsSync(file)) throw new UserError(`${file} is missing. Run /agent-boilerplate to create it.`);
  const { default: config } = await import(pathToFileURL(file).href);
  return {
    base: 'origin/main', steps: [], sources: ['**'], ignore: [], rules: [], customRules: [],
    ...config,
    layout: { names: [], boundaries: [], ...config.layout },
    instructions: { file: 'AGENTS.md', maxWords: 1600, docs: ['docs/**/*.md'], ...config.instructions },
    proof: { visible: [], viewports: ['desktop', 'mobile'], ...config.proof },
  };
}

export const slash = (path) => path.replaceAll('\\', '/');

/** `**`, `*`, `?` and `{a,b}`, matched against a whole path with forward slashes. */
export function globToRegExp(glob) {
  let out = '';
  let depth = 0;
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*' && glob[i + 1] === '*') {
      i++;
      if (glob[i + 1] === '/') { i++; out += '(?:[^/]+/)*'; } else out += '.*';
    } else if (c === '*') out += '[^/]*';
    else if (c === '?') out += '[^/]';
    else if (c === '{') { depth++; out += '(?:'; }
    else if (c === '}' && depth) { depth--; out += ')'; }
    else if (c === ',' && depth) out += '|';
    else out += c.replace(/[.+^$()|[\]\\{}]/, '\\$&');
  }
  return new RegExp(`^${out}$`);
}

const compiled = new Map();
export function matches(path, globs) {
  return [globs].flat().filter(Boolean).some((glob) => {
    if (!compiled.has(glob)) compiled.set(glob, globToRegExp(glob));
    return compiled.get(glob).test(path);
  });
}

export function git(args, { cwd = ROOT, input, trim = true } = {}) {
  const out = execFileSync('git', args, {
    cwd, input, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'],
  });
  return trim ? out.trim() : out;
}
export function tryGit(args, options) {
  try { return git(args, options); } catch { return null; }
}

/** Tracked and untracked files that exist, so uncommitted work is checked too. */
export function repoFiles(globs) {
  const all = git(['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { trim: false }).split('\0');
  return [...new Set(all)].filter((file) => file && (!globs || matches(file, globs)) &&
    statSync(join(ROOT, file), { throwIfNoEntry: false })?.isFile());
}

export function mergeBase(ref) {
  const found = tryGit(['merge-base', ref, 'HEAD']);
  if (!found) {
    throw new UserError(`No common commit with "${ref}". Run \`git fetch origin\`, or set \`base\` in scripts/agent/config.mjs.`);
  }
  return found;
}

/** Files that differ from the merge base with `ref`, deleted ones included. Uncommitted work counts. */
export function changedFiles(ref, { committedOnly = false } = {}) {
  const base = mergeBase(ref);
  const diff = ['diff', '--name-only', '-z', '--no-renames', base, ...(committedOnly ? ['HEAD'] : [])];
  const files = git(diff, { trim: false }).split('\0');
  if (!committedOnly) {
    files.push(...git(['ls-files', '-z', '--others', '--exclude-standard'], { trim: false }).split('\0'));
  }
  return { base, files: [...new Set(files.filter(Boolean))].sort() };
}

/** Reads files 32 at a time: one by one is very slow on Windows the first time a virus scanner sees them. */
export async function readAll(files) {
  const out = new Map();
  const queue = [...files];
  await Promise.all(Array.from({ length: 32 }, async () => {
    while (queue.length) {
      const file = queue.shift();
      const bytes = await readFile(join(ROOT, file)).catch(() => null);
      if (bytes && !bytes.subarray(0, 8000).includes(0)) out.set(file, bytes.toString('utf8').replaceAll('\r\n', '\n'));
    }
  }));
  return out;
}

export const readJson = (file, fallback) => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : fallback);
export const sha = (text) => createHash('sha256').update(text).digest('hex');
/** Short and stable for this folder: names containers, databases and ports so that two worktrees never share one. */
export const CHECKOUT = sha(slash(ROOT).toLowerCase()).slice(0, 8);

/** Options after the command: `--name value`, `--flag`, and the rest in `_`. */
export function parseArgs(argv, { values = [], flags = [] } = {}) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--')) { out._.push(arg); continue; }
    const [name, inline] = arg.slice(2).split(/=(.*)/s);
    const key = name.replace(/-(\w)/g, (_, c) => c.toUpperCase());
    if (values.includes(name)) {
      const value = inline ?? argv[++i];
      if (value === undefined) throw new UserError(`--${name} needs a value`);
      out[key] = value;
    } else if (flags.includes(name)) out[key] = true;
    else throw new UserError(`Unknown option --${name}. Options: ${[...values, ...flags].map((n) => `--${n}`).join(', ') || 'none'}`);
  }
  return out;
}

/** Git Bash turns an argument like /settings into C:/Program Files/Git/settings. This turns it back. */
export const fixRoute = (arg) => slash(arg).replace(/^[A-Za-z]:\/(?:.*\/)?Git(?=\/|$)/, '') || '/';

/** One path as a shell argument. Names come from a branch somebody else may have written. */
export function quote(path) {
  if (/[\0\r\n]/.test(path)) throw new UserError(`Refusing a file name with a line break: ${JSON.stringify(path)}`);
  if (process.platform !== 'win32') return `'${path.replaceAll("'", `'\\''`)}'`;
  if (/["%!]/.test(path)) throw new UserError(`Refusing a file name that cmd.exe would expand: ${path}`);
  return `"${path}"`;
}

export function killTree(pid) {
  if (!pid) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
  } else {
    try { process.kill(-pid, 'SIGKILL'); } catch { try { process.kill(pid, 'SIGKILL'); } catch { /* already gone */ } }
  }
}

/** Runs one command line of the config and keeps its output. */
export function runCommand(command, { cwd = ROOT, env = {}, timeoutMs = 20 * 60_000, echo = false } = {}) {
  return new Promise((done) => {
    const child = spawn(command, {
      cwd, shell: true, windowsHide: true, detached: process.platform !== 'win32',
      stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ...env },
    });
    let output = '';
    let timedOut = false;
    const collect = (data) => { output += data; if (echo) process.stdout.write(data); };
    child.stdout.on('data', collect);
    child.stderr.on('data', collect);
    const timer = setTimeout(() => { timedOut = true; killTree(child.pid); }, timeoutMs);
    child.on('error', (error) => { output += `\n${error.message}`; });
    child.on('close', (code) => { clearTimeout(timer); done({ code: code ?? 1, timedOut, output }); });
  });
}

/** True while a process with this id is alive. */
export function alive(pid) {
  try { process.kill(pid, 0); return true; } catch (error) { return error.code === 'EPERM'; }
}

/** When a process started. A process id is reused, so nothing is killed unless this still matches. */
export function startedAt(pid) {
  const [cmd, args] = process.platform === 'win32'
    ? ['powershell.exe', ['-NoProfile', '-Command', `(Get-Process -Id ${Number(pid)} -ErrorAction Stop).StartTime.ToFileTimeUtc()`]]
    : ['ps', ['-o', 'lstart=', '-p', String(pid)]];
  const result = spawnSync(cmd, args, { encoding: 'utf8', windowsHide: true });
  return result.status === 0 ? result.stdout.trim() : null;
}

/** owner/name of the GitHub remote, from an https or ssh address. */
export function repoSlug(remote = git(['config', '--get', 'remote.origin.url'])) {
  const found = remote.trim().match(/github\.com[:/]([^/]+\/[^/]+?)(?:\.git)?\/?$/);
  if (!found) throw new UserError('`origin` is not a GitHub repository.');
  return found[1];
}
