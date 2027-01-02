#!/usr/bin/env node
// Lists what the user typed after the first message of each agent session about this repository. That is where the
// corrections are. It reads the transcripts of Claude Code and Codex on this computer, sends nothing anywhere and writes
// nothing. Credentials and email addresses are removed. Lines with `!` sound like a correction; read the others too.
//
//   node corrections.mjs [dir] [--days 30] [--limit 150] [--also <part of a folder name>]
//
// --also finds sessions of worktrees that no longer exist, for example --also worktrees/my-app
import { execFileSync } from 'node:child_process';
import { createReadStream, existsSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { redact } from '../assets/engine/secrets.mjs';

const SIGNAL = /\b(?:no|nope|don'?t|stop|wrong|again|still|instead|undo|revert|never|always|forgot|missing|not what|i (?:said|asked|told)|why (?:did|are|is)|should(?:n'?t)? have)\b|(?<!\p{L})(?:não|nao|de novo|errado|ainda|por ?qu[eê]|pare|nunca|sempre|falt(?:a|ou)|esqueceu)(?!\p{L})/iu;
const INJECTED = /^\s*(?:<(?!pasted_content)[a-z]|# AGENTS\.md|Caveat:|This session is being continued|\[SYSTEM|Update on pull request #|Pull request #\d+ \(http)/i;
const QUOTE = /(?:\[assistant-quote-\d+\]\s*)?<assistant_citations>[\s\S]*?<\/assistant_citations>/g;
const EMAIL = /[\w.+-]+@[\w-]+\.[\w.-]+/g;

export const clean = (text) => redact(text).replace(EMAIL, '[email]').replace(/\s+/g, ' ').trim();

/** What the user typed in one line of a transcript, or null. */
export function typed(entry) {
  const claude = entry.type === 'user' && !entry.isMeta && !entry.isSidechain && !entry.isCompactSummary;
  const codex = entry.type === 'response_item' && entry.payload?.type === 'message' && entry.payload.role === 'user';
  if (!claude && !codex) return null;
  const content = claude ? entry.message?.content : entry.payload.content;
  const parts = typeof content === 'string' ? [content] : (content ?? []).filter((part) => /^(?:input_)?text$/.test(part.type)).map((part) => part.text);
  return parts.filter((part) => part && !INJECTED.test(part)).join('\n').replace(QUOTE, '').trim() || null;
}

const slash = (path) => path.replaceAll('\\', '/').replace(/\/+$/, '');
const slug = (url) => slash(url ?? '').replace(/\.git$/, '').split(/[/:]/).slice(-2).join('/').toLowerCase();

/** Whether a session was about this repository, from the folder and the remote it recorded. */
export function belongs({ cwd, remote }, { folders, origin, also }) {
  if (origin && remote && slug(remote) === slug(origin)) return true;
  const here = slash(cwd ?? '').toLowerCase();
  return Boolean(here) && (folders.some((folder) => here === folder || here.startsWith(`${folder}/`)) || also.some((part) => here.includes(slash(part).toLowerCase())));
}

async function readSession(file, repo) {
  const messages = [];
  let known = false;
  const lines = createInterface({ input: createReadStream(file, 'utf8'), crlfDelay: Number.POSITIVE_INFINITY });
  for await (const line of lines) {
    if (known && !line.includes('"user"')) continue;
    let entry;
    try { entry = JSON.parse(line); } catch { continue; }
    if (!known) {
      const cwd = entry.cwd ?? (entry.type === 'session_meta' ? entry.payload?.cwd : undefined);
      if (cwd) {
        if (!belongs({ cwd, remote: entry.payload?.git?.repository_url }, repo)) { lines.close(); return null; }
        known = true;
      }
    }
    const text = typed(entry);
    if (text && text !== messages.at(-1)?.text) messages.push({ text, at: entry.timestamp ?? '' });
  }
  return known ? messages : null;
}

function recent(folder, since) {
  if (!existsSync(folder)) return [];
  return readdirSync(folder, { recursive: true }).filter((file) => file.endsWith('.jsonl') && !/subagents/.test(file))
    .map((file) => join(folder, file)).filter((file) => statSync(file).mtimeMs >= since);
}

async function main(argv) {
  const options = { days: '30', limit: '150' };
  const also = [];
  let dir = '.';
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--also') also.push(argv[++i]);
    else if (['--days', '--limit'].includes(argv[i])) options[argv[i].slice(2)] = argv[++i];
    else dir = argv[i];
  }
  const git = (...args) => { try { return execFileSync('git', args, { cwd: resolve(dir), encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return ''; } };
  const folders = git('worktree', 'list', '--porcelain').split('\n').filter((line) => line.startsWith('worktree ')).map((line) => slash(line.slice(9).trim()).toLowerCase());
  const repo = { folders: folders.length ? folders : [slash(resolve(dir)).toLowerCase()], origin: git('config', '--get', 'remote.origin.url').trim(), also };
  const since = Date.now() - Number(options.days) * 86_400_000;
  const claude = process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude');
  const codex = process.env.CODEX_HOME ?? join(homedir(), '.codex');
  const files = [...recent(join(claude, 'projects'), since), ...recent(join(codex, 'sessions'), since)];
  const found = [];
  let sessions = 0;
  const queue = [...files];
  await Promise.all(Array.from({ length: 8 }, async () => {
    for (let file = queue.pop(); file; file = queue.pop()) {
      const messages = await readSession(file, repo);
      if (!messages) continue;
      sessions++;
      found.push(...messages.slice(1));
    }
  }));
  found.sort((a, b) => b.at.localeCompare(a.at));
  const shown = found.slice(0, Number(options.limit));
  for (const { text, at } of shown) {
    const line = clean(text);
    console.log(`${SIGNAL.test(line) ? '!' : ' '} ${at.slice(0, 10)}  ${line.length > 320 ? `${line.slice(0, 320)}…` : line}`);
  }
  console.log(`\n${sessions} sessions about this repository in ${options.days} days, out of ${files.length}. ${shown.length} of ${found.length} later messages shown.`);
  if (!sessions) console.log('Nothing found. For worktrees that were removed, use --also with a part of their folder name.');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
