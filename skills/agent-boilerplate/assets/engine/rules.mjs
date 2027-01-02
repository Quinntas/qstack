// The ratchet. Every rule counts something in a file. `baseline.json` holds the counts that existed when the rule
// arrived: a file may lose some and never gain any. Most rules start from starter-rules.mjs; names, sizes and import
// boundaries come from `layout` in the config.
import { writeFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { AGENT_DIR, git, matches, mergeBase, readAll, readJson, repoFiles, tryGit, UserError } from './lib.mjs';
import { starterRules } from './starter-rules.mjs';

export const BASELINE = join(AGENT_DIR, 'baseline.json');
const TESTS = ['**/*.{test,spec,e2e}.*', '**/{test,tests,__tests__}/**', '**/test_*.py', '**/*_test.{py,go}', '**/*Tests.cs'];
export const isTest = (file) => matches(file, TESTS);

const HASH_COMMENTS = /\.(py|rb|sh|ya?ml|toml)$/;
/**
 * The source with the parts a rule does not ask for blanked out, line breaks kept: `code` has no comments and no
 * strings, `uncommented` keeps the strings, `comments` keeps only the comments and `raw` is everything. It reads text,
 * not syntax: a quote inside a regular expression can hide the rest of that one line.
 */
export function view(file, source, want) {
  if (want === 'raw') return source;
  const hash = HASH_COMMENTS.test(file);
  let out = '';
  let i = 0;
  const blank = (text) => text.replace(/[^\n]/g, ' ');
  const take = (end, kind) => {
    const text = source.slice(i, end);
    const keep = kind === 'comment' ? want === 'comments' : want === 'uncommented';
    out += keep ? text : blank(text);
    i = end;
  };
  const until = (mark, from) => { const at = source.indexOf(mark, from); return at < 0 ? source.length : at + mark.length; };
  const lineEnd = (from) => { const at = source.indexOf('\n', from); return at < 0 ? source.length : at; };
  while (i < source.length) {
    const c = source[i];
    const two = source.slice(i, i + 2);
    const three = source.slice(i, i + 3);
    if (hash ? c === '#' : two === '//') take(lineEnd(i), 'comment');
    else if (!hash && two === '/*') take(until('*/', i + 2), 'comment');
    else if (hash && (three === '"""' || three === "'''")) take(until(three, i + 3), 'comment');
    else if (c === '"' || c === "'" || c === '`') {
      let end = i + 1;
      while (end < source.length && source[end] !== c && (c === '`' || source[end] !== '\n')) end += source[end] === '\\' ? 2 : 1;
      take(Math.min(end + 1, source.length), 'string');
    } else {
      out += want === 'comments' ? blank(c) : c;
      i++;
    }
  }
  return out;
}

const NAME_STYLES = {
  'kebab-case': /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
  snake_case: /^_*[a-z0-9]+(?:_[a-z0-9]+)*_*$/,
  PascalCase: /^[A-Z][A-Za-z0-9]*$/,
  camelCase: /^[a-z][A-Za-z0-9]*$/,
};

function importsOf(file, source) {
  const found = [];
  const pattern = /\.py$/.test(file) ? /^\s*(?:from\s+([\w.]+)\s+import|import\s+([\w.]+))/gm
    : /\.cs$/.test(file) ? /^\s*using\s+(?:static\s+)?([\w.]+)\s*;/gm
    : /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\brequire\s*\(\s*)["']([^"'\n]+)["']/g;
  for (const match of source.matchAll(pattern)) found.push({ spec: match[1] ?? match[2], index: match.index });
  return found;
}

/** Rules made from `layout`: file names, file length and who may import whom. */
function layoutRules({ names, maxLines, boundaries, aliases = {} }) {
  const rules = names.map(({ files, style, except }, index) => {
    const allowed = NAME_STYLES[style];
    if (!allowed) throw new UserError(`Unknown name style "${style}". Use one of: ${Object.keys(NAME_STYLES).join(', ')}`);
    return {
      id: `file-name${names.length > 1 ? `-${index + 1}` : ''}`, files, except, tests: 'both',
      find: (file) => (allowed.test(posix.basename(file).split('.')[0]) ? [] : [0]),
      fix: `File names here are ${style}. Rename it and its imports.`,
      example: { bad: '', badName: 'bad Name_Example' },
    };
  });
  if (maxLines) {
    const limit = typeof maxLines === 'number' ? { lines: maxLines } : maxLines;
    rules.push({
      id: 'file-length', files: limit.files, except: limit.except, tests: 'skip',
      // One count for each line above the limit, so a file that is already too long cannot grow.
      find: (_, source) => Array.from({ length: Math.max(0, source.split('\n').length - limit.lines) }, () => source.length),
      fix: `Files stay under ${limit.lines} lines. Split this one by responsibility.`,
      example: { bad: '\n'.repeat(limit.lines + 5), good: '\n' },
    });
  }
  for (const [index, { from, never, except, fix, id }] of boundaries.entries()) {
    rules.push({
      id: id ?? `boundary-${index + 1}`, files: from, except, tests: 'both', text: 'uncommented',
      find: (file, source) => importsOf(file, source).filter(({ spec }) => {
        const alias = Object.keys(aliases).find((key) => spec.startsWith(key));
        const path = alias ? aliases[alias] + spec.slice(alias.length)
          : spec.startsWith('.') && !/\.py$/.test(file) ? posix.normalize(posix.join(posix.dirname(file), spec)) : spec;
        // `src/server/**` also has to catch an import of `src/server` itself, and Python's `src.server.db`.
        return [path, `${path}/index`, path.replaceAll('.', '/')].some((candidate) => matches(candidate, never));
      }).map(({ index: at }) => at),
      fix, example: { boundary: true },
    });
  }
  return rules;
}

/** The rules the config asks for: starter groups by name, its own rules, and its layout. */
export function activeRules(config) {
  const starters = config.rules.flatMap((group) => {
    const found = starterRules.filter((rule) => rule.group === group || rule.id === group);
    if (!found.length) throw new UserError(`No starter rule or group "${group}". Groups: ${[...new Set(starterRules.map((r) => r.group))].join(', ')}`);
    return found;
  });
  const scopes = config.ruleScopes ?? {};
  const off = new Set(config.rulesOff ?? []);
  const rules = [...starters.map((rule) => ({ ...rule, ...scopes[rule.id] })), ...config.customRules, ...layoutRules(config.layout)]
    .filter((rule) => !off.has(rule.id));
  const ids = rules.map((rule) => rule.id);
  const twice = ids.find((id, index) => ids.indexOf(id) !== index);
  if (twice) throw new UserError(`Two rules are called "${twice}".`);
  const silent = rules.find((rule) => !rule.fix);
  if (silent) throw new UserError(`Rule "${silent.id}" has no \`fix\`. Say what to do instead: that message is all an agent sees.`);
  return rules;
}

export function applies(rule, file, config) {
  const wanted = rule.tests ?? 'skip';
  if (wanted !== 'both' && (wanted === 'only') !== isTest(file)) return false;
  if (!rule.everywhere && !matches(file, config.sources)) return false;
  return matches(file, rule.files ?? '**') && !matches(file, [...config.ignore, ...[rule.except ?? []].flat()]);
}

/** Where a rule matches in one file, as line numbers. */
export function locate(rule, file, source) {
  const text = view(file, source, rule.text ?? (rule.find ? 'raw' : 'code'));
  const at = rule.find ? rule.find(file, text) : [...text.matchAll(rule.pattern)].map((match) => match.index);
  const lines = source.split('\n');
  return at.map((index) => source.slice(0, index).split('\n').length)
    .filter((line) => !rule.allow || ![lines[line - 1], lines[line - 2]].some((text) => text && rule.allow.test(text)));
}

export function scan(rules, sources, config) {
  const counts = Object.fromEntries(rules.map((rule) => [rule.id, {}]));
  const places = new Map();
  for (const rule of rules) {
    for (const [file, source] of sources) {
      if (!applies(rule, file, config)) continue;
      const lines = locate(rule, file, source);
      if (!lines.length) continue;
      counts[rule.id][file] = lines.length;
      places.set(`${rule.id}\0${file}`, lines);
    }
  }
  return { counts, places };
}

/** What is above the baseline, ready to print, and how many uses were removed since it was written. */
export function compare(rules, { counts, places }, baseline) {
  const problems = [];
  let removed = 0;
  for (const rule of rules) {
    const known = baseline[rule.id] ?? {};
    for (const [file, count] of Object.entries(counts[rule.id])) {
      const before = known[file] ?? 0;
      if (count <= before) continue;
      const lines = [...new Set(places.get(`${rule.id}\0${file}`))];
      problems.push(`${file}:${lines.slice(0, 8).join(',')}  ${rule.id}: ${count}${before ? `, the baseline allows ${before}` : ''}\n    ${rule.fix}`);
    }
    for (const [file, before] of Object.entries(known)) removed += Math.max(0, before - (counts[rule.id][file] ?? 0));
  }
  return { problems, removed };
}

const sortKeys = (object) => Object.fromEntries(Object.entries(object).sort(([a], [b]) => (a < b ? -1 : 1)));

export async function rulesCommand(config, { write = false } = {}) {
  const rules = activeRules(config);
  const sources = await readAll(repoFiles().filter((file) => rules.some((rule) => applies(rule, file, config))));
  const result = scan(rules, sources, config);
  const baseline = readJson(BASELINE, {});
  if (write) {
    writeFileSync(BASELINE, `${JSON.stringify(Object.fromEntries(rules.map((rule) => [rule.id, sortKeys(result.counts[rule.id])])), null, 2)}\n`);
    const total = Object.values(result.counts).flatMap(Object.values).reduce((sum, count) => sum + count, 0);
    console.log(`Baseline written: ${rules.length} rules, ${total} existing uses.`);
    return 0;
  }
  const { problems, removed } = compare(rules, result, baseline);
  if (problems.length) {
    console.error(`${problems.length} problem(s). Fix the cause; do not raise the baseline.\n\n${problems.join('\n')}`);
    return 1;
  }
  console.log(`${rules.length} rules hold over ${sources.size} files.`);
  if (removed) console.log(`${removed} old use(s) are gone. Lower the baseline: node scripts/agent.mjs rules --write`);
  return 0;
}

/** Entries of a baseline that grew between two versions. A moved file keeps its count; a new rule may bring its own. */
export function growth(before, after, renames = new Map()) {
  const grown = [];
  for (const [rule, files] of Object.entries(after)) {
    if (!(rule in before)) continue;
    for (const [file, count] of Object.entries(files)) {
      const allowed = before[rule][file] ?? before[rule][renames.get(file)] ?? 0;
      if (count > allowed) grown.push(`${rule}: ${file} went from ${allowed} to ${count}`);
    }
  }
  return grown;
}

export function baselineGrowth(ref) {
  const base = mergeBase(ref);
  const before = tryGit(['show', `${base}:scripts/agent/baseline.json`]);
  if (!before) return [];
  const renames = new Map(git(['diff', '--name-status', '-M', base, 'HEAD']).split('\n')
    .filter((line) => line.startsWith('R')).map((line) => line.split('\t')).map(([, from, to]) => [to, from]));
  return growth(JSON.parse(before), readJson(BASELINE, {}), renames);
}

/** A path inside the rule's scope, to plant an example at. */
function examplePath(rule, config, name = 'planted-example') {
  const extensions = ['ts', 'tsx', 'js', 'jsx', 'mjs', 'py', 'cs', 'go', 'rs', 'yml', 'md'];
  const folders = (glob) => {
    const plain = glob.replace(/\{([^},]*)[^}]*\}/g, '$1').replace(/\*\*\/?/g, '').replace(/\*/g, 'x');
    return plain.includes('/') ? plain.slice(0, plain.lastIndexOf('/') + 1) : '';
  };
  const roots = [...new Set([...[rule.files ?? []].flat(), ...config.sources].map(folders)), ''];
  const shapes = rule.tests === 'only' ? [`${name}.test.`, `test_${name.replaceAll('-', '_')}.`, 'PlantedTests.'] : [`${name}.`];
  for (const root of roots) for (const ext of extensions) for (const shape of shapes) {
    const file = `${root}${shape}${ext}`;
    if (applies(rule, file, config)) return file;
  }
  return null;
}

/** Breaks every rule on purpose, in memory, and checks that it is caught. A rule nobody saw fail may check nothing. */
export function selftestRules(config) {
  return activeRules(config).map((rule) => {
    const example = rule.example;
    if (!example) return { id: rule.id, ok: false, note: 'has no `example: {bad, good}`, so nobody knows if it works' };
    const file = example.file ?? examplePath(rule, config, example.badName);
    if (!file || !applies(rule, file, config)) return { id: rule.id, ok: false, note: 'no file can match its `files` and the config\'s `sources`' };
    let { bad, good } = example;
    if (example.boundary) {
      const { never } = config.layout.boundaries.find((entry, index) => (entry.id ?? `boundary-${index + 1}`) === rule.id);
      const target = [never].flat()[0].replace(/\*\*?/g, 'planted').replace(/\{([^},]*)[^}]*\}/g, '$1');
      bad = /\.py$/.test(file) ? `import ${target.replaceAll('/', '.')}\n` : /\.cs$/.test(file) ? `using ${target.replaceAll('/', '.')};\n`
        : `import x from '${/^[\w@]/.test(target) && !target.includes('/') ? target : posix.relative(posix.dirname(file), target).replace(/^(?!\.)/, './')}';\n`;
      good = '';
    }
    if (!locate(rule, file, bad).length) return { id: rule.id, ok: false, note: `does not catch its own bad example in ${file}` };
    if (good !== undefined && locate(rule, file, good).length) return { id: rule.id, ok: false, note: 'also fails on its good example' };
    return { id: rule.id, ok: true, note: `in ${file}` };
  });
}
