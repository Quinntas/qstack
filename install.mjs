#!/usr/bin/env node
// Install only into the selected agent's personal directory. Never overwrite a local skill.
import { chmodSync, copyFileSync, cpSync, existsSync, lstatSync, mkdirSync,
  mkdtempSync, readFileSync, readdirSync, renameSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const root = fileURLToPath(new URL('.', import.meta.url));
const args = process.argv.slice(2);
const [agent, mode] = args;
const help = 'Usage: node install.mjs codex|claude|antigravity|both|all [--skills-only]\n' +
  '  both = Codex and Claude Code, all = all three agents';
if (agent === '--help') {
  console.log(help);
  process.exit(0);
}
if (!['codex', 'claude', 'antigravity', 'both', 'all'].includes(agent) ||
    (mode !== undefined && mode !== '--skills-only') || args.length > 2) {
  console.error(help);
  process.exit(2);
}

const names = readdirSync(join(root, 'skills'), { withFileTypes: true })
  .filter(d => d.isDirectory() && existsSync(join(root, 'skills', d.name, 'SKILL.md')))
  .map(d => d.name).sort();

const targets = new Set();
if (['codex', 'both', 'all'].includes(agent)) targets.add(join(homedir(), '.agents'));
if (['claude', 'both', 'all'].includes(agent)) {
  targets.add(resolve(process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude')));
}
if (['antigravity', 'all'].includes(agent)) targets.add(join(homedir(), '.gemini', 'config'));

function present(path) {
  return !!lstatSync(path, { throwIfNoEntry: false });
}

function installRuntime(home) {
  const tools = join(home, 'tools');
  const dest = join(tools, 'ui-proof');
  const manifest = join(root, 'runtime');
  if (present(dest)) {
    const lock = join(dest, 'package-lock.json');
    if (!existsSync(lock) || !readFileSync(lock).equals(readFileSync(join(manifest, 'package-lock.json'))) ||
        !existsSync(join(dest, 'node_modules', 'playwright', 'cli.js'))) {
      throw Error('Existing runtime differs or is incomplete. Preserved ' + dest +
        '. Review it separately or use --skills-only.');
    }
    console.log('Using existing runtime in ' + dest);
  } else {
    mkdirSync(tools, { recursive: true });
    const stage = mkdtempSync(join(tools, '.qstack-'));
    for (const file of ['package.json', 'package-lock.json']) {
      copyFileSync(join(manifest, file), join(stage, file));
    }
    console.log('Preparing browser tools in ' + stage);
    const options = { cwd: stage, stdio: 'inherit' };
    const flags = ['ci', '--ignore-scripts', '--legacy-peer-deps', '--no-audit', '--no-fund'];
    if (process.platform === 'win32') {
      // All arguments are constants. No user-supplied strings go through cmd.
      execFileSync('cmd.exe', ['/d', '/c', 'npm.cmd', ...flags], options);
    } else {
      execFileSync('npm', flags, options);
    }
    renameSync(stage, dest);
  }
  const cli = join(dest, 'node_modules', 'playwright', 'cli.js');
  execFileSync(process.execPath, [cli, 'install', 'chromium'], { cwd: dest, stdio: 'inherit' });
}

for (const home of targets) {
  if (!mode) installRuntime(home);
  const skills = join(home, 'skills');
  mkdirSync(skills, { recursive: true });
  let added = 0;
  for (const name of names) {
    const dest = join(skills, name);
    if (present(dest)) {
      console.log('Preserved ' + dest);
      continue;
    }
    cpSync(join(root, 'skills', name), dest, { recursive: true, force: false, errorOnExist: true });
    if (name === 'babysit-pr' && process.platform !== 'win32') {
      chmodSync(join(dest, 'scripts', 'pr-wait'), 0o755);
    }
    added++;
  }
  console.log(skills + ' — ' + added + ' installed, ' + (names.length - added) + ' preserved.');
}
