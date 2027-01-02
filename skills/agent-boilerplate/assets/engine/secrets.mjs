// Finds credentials in files. It never prints one.
import { git, readAll, repoFiles } from './lib.mjs';

const PATTERNS = [
  ['GitHub token', /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{60,})\b/g],
  ['Anthropic key', /\bsk-ant-[A-Za-z0-9_-]{30,}/g],
  ['OpenAI key', /\bsk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{40,}/g],
  ['Google key', /\bAIza[A-Za-z0-9_-]{35}\b/g],
  ['AWS key', /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g],
  ['Slack token', /\bxox[abprs]-[A-Za-z0-9-]{20,}/g],
  ['Stripe key', /\b[sr]k_live_[A-Za-z0-9]{20,}/g],
  ['npm token', /\bnpm_[A-Za-z0-9]{36}\b/g],
  ['private key', /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----\s*[A-Za-z0-9+/=]{20}/g],
  ['password in an address', /\b[a-z][a-z0-9+.-]*:\/\/[^\s:@/"'`<>$]+:([^\s@/"'`<>$]{6,})@([^\s/"'`:]+)/gi],
  ['hard-coded secret', /\b(?:password|passwd|secret|token|api_?key|client_?secret|access_?key)["']?\s*[:=]\s*["']([A-Za-z0-9+/_=.-]{20,})["']/gi],
];
const PLACEHOLDER = /example|placeholder|changeme|dummy|fake|sample|your[-_]|xxxx|\.\.\.|test|local|^(.)\1+$|process\.env|\{\{/i;
const LOCAL_HOST = /^(?:localhost|127\.|0\.0\.0\.0|\[?::1|[a-z_-]+$)/i;
const ALLOWED = /secret-scan: allow \S+/;

/** At least a digit, both cases or a separator: a plain word such as `submitButtonPressedTwice` is not a secret. */
const looksRandom = (value) => /\d/.test(value) && /[a-z]/i.test(value) && new Set(value).size >= 10;

/** The text without its credentials, for anything that gets printed or kept. */
export function redact(text) {
  return PATTERNS.reduce((result, [kind, pattern]) => result.replace(pattern, `[${kind}]`), text);
}

export function findSecrets(source) {
  const lines = source.split('\n');
  const found = new Map();
  for (const [kind, pattern] of PATTERNS) {
    for (const match of source.matchAll(pattern)) {
      if (kind === 'password in an address' && (PLACEHOLDER.test(match[1]) || LOCAL_HOST.test(match[2]))) continue;
      if (kind === 'hard-coded secret' && (PLACEHOLDER.test(match[0]) || !looksRandom(match[1]))) continue;
      const line = source.slice(0, match.index).split('\n').length;
      if (ALLOWED.test(lines[line - 1]) || ALLOWED.test(lines[line - 2] ?? '')) continue;
      if (!found.has(line)) found.set(line, kind);
    }
  }
  return [...found].map(([line, kind]) => ({ line, kind }));
}

const ENV_FILE = /(?:^|\/)\.env(?:\.(?!example$|sample$|template$|dist$)[\w.-]+)?$/;

export async function secretsCommand(config, { staged = false } = {}) {
  const files = staged
    ? git(['diff', '--cached', '--name-only', '-z', '--diff-filter=ACMR'], { trim: false }).split('\0').filter(Boolean)
    : repoFiles();
  // What a commit would hold, which can differ from the file on disk.
  const sources = staged ? new Map(files.map((file) => [file, git(['show', `:${file}`], { trim: false })])) : await readAll(files);
  const problems = files.filter((file) => ENV_FILE.test(file) && !(config.envFilesAllowed ?? []).includes(file))
    .map((file) => `${file}  is an .env file. Add it to .gitignore and run \`git rm --cached\` on it.`);
  for (const [file, source] of sources) {
    for (const { line, kind } of findSecrets(source)) problems.push(`${file}:${line}  ${kind}`);
  }
  if (!problems.length) { console.log(`No credentials in ${files.length} ${staged ? 'staged ' : ''}files.`); return 0; }
  console.error(`${problems.length} possible credential(s):\n${problems.join('\n')}\n
Load it from the environment. If it was ever pushed, replace it at the provider too: git history keeps it.
A false alarm takes \`secret-scan: allow <reason>\` in a comment on the line or the one above.`);
  return 1;
}
