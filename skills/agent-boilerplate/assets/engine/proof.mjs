// What a pull request shows: `add` takes a picture or recording made elsewhere, `publish` uploads the proof and prints
// its Markdown, `gate` is the CI check, `sweep-proof` deletes old uploads.
//
// GitHub has no API to attach an image, so the files go to a branch of their own, `pr-assets/<branch>`, which shares no
// history with the code. Links name the commit: an image that was published again never comes from a cache.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { makeClip } from './clip.mjs';
import { changedFiles, git, matches, readJson, repoSlug, ROOT, tryGit, UserError, WORK } from './lib.mjs';
import { isTest } from './rules.mjs';

export const PROOF_DIR = join(WORK, 'proof');
const PREFIX = 'pr-assets/';
const SIDES = ['before', 'after'];
const WIDTHS = { desktop: 480, tablet: 320, mobile: 240 };
const TITLES = { desktop: 'Desktop', tablet: 'Tablet', mobile: 'Phone' };
export const safeName = (text) => text.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, 60);

/** The changed files that decide what people see. */
export const visibleChanges = (config, files) => files.filter((file) => matches(file, config.proof.visible) && !isTest(file));

const blobOf = (file) => (existsSync(join(ROOT, file)) ? git(['hash-object', '--', file]) : 'deleted');
/** The visible files of this change as they are now. Proof is old once one of them differs. */
export function captureState(config) {
  let files = [];
  try { files = visibleChanges(config, changedFiles(config.base).files); } catch { /* no base yet: a new repository */ }
  return Object.fromEntries(files.map((file) => [file, blobOf(file)]));
}

export function addCommand(config, [file], options) {
  if (!file || !existsSync(file)) throw new UserError('Usage: node scripts/agent.mjs add <picture or recording> --screen <name> [--viewport desktop] [--before]');
  if (!options.screen) throw new UserError('Say what it shows: --screen <name>');
  const side = options.before ? 'before' : 'after';
  const viewport = options.viewport ?? 'desktop';
  const dir = join(PROOF_DIR, safeName(options.screen));
  const target = join(dir, `${side}-${viewport}`);
  mkdirSync(dir, { recursive: true });
  const kind = extname(file).toLowerCase();
  if (['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(kind)) copyFileSync(file, `${target}${kind}`);
  else if (['.webm', '.mp4', '.mov', '.mkv'].includes(kind)) makeClip(file, target, config.proof.clip);
  else throw new UserError(`${kind || 'This file'} is neither a picture nor a recording.`);
  writeFileSync(`${target}.json`, JSON.stringify({ side, screen: safeName(options.screen), viewport, isNew: Boolean(options.new), state: captureState(config), at: new Date().toISOString() }, null, 2));
  console.log(`Added ${side} of ${options.screen} (${viewport}).`);
  return 0;
}

/** Every capture under .agent-work/proof, or only the named screens. */
export function collect(names = [], root = PROOF_DIR) {
  const screens = existsSync(root) ? readdirSync(root).filter((name) => statSync(join(root, name)).isDirectory()) : [];
  const missing = names.find((name) => !screens.includes(safeName(name)));
  if (missing) throw new UserError(`No proof called "${missing}". There is: ${screens.join(', ') || 'none'}`);
  return screens.filter((screen) => !names.length || names.map(safeName).includes(screen)).map((screen) => {
    const dir = join(root, screen);
    const files = readdirSync(dir).sort();
    const captures = files.filter((file) => /^(?:before|after)-[\w-]+\.json$/.test(file)).map((file) => {
      const stem = file.slice(0, -5);
      const images = files.filter((name) => name.startsWith(`${stem}.`) && !name.endsWith('.json'));
      return {
        ...readJson(join(dir, file)),
        still: images.find((name) => /\.(?:png|jpe?g|webp)$/.test(name)), gif: images.find((name) => name.endsWith('.gif')), mp4: images.find((name) => name.endsWith('.mp4')),
        steps: files.filter((name) => name.startsWith(`${stem}--`) && name.endsWith('.png')),
      };
    });
    const text = Object.fromEntries(SIDES.map((side) => [side, existsSync(join(dir, `${side}.txt`)) ? readFileSync(join(dir, `${side}.txt`), 'utf8') : null]));
    return { screen, dir, captures, text, command: readJson(join(dir, 'command.json'), null)?.command };
  });
}

const fence = (text) => { const mark = '`'.repeat(Math.max(3, ...[...text.matchAll(/`+/g)].map(([run]) => run.length + 1))); return `${mark}text\n${text.trim()}\n${mark}`; };

export function renderMarkdown(screens, link, { steps = false } = {}) {
  return screens.map(({ screen, captures, text, command }) => {
    const rows = Object.keys(TITLES).concat(captures.map((item) => item.viewport)).filter((name, index, all) => all.indexOf(name) === index)
      .map((viewport) => [viewport, SIDES.map((side) => captures.find((item) => item.viewport === viewport && item.side === side))]).filter(([, pair]) => pair.some(Boolean));
    const isNew = captures.some((item) => item.isNew);
    const cell = (item) => {
      if (!item) return isNew ? 'new' : '';
      const width = WIDTHS[item.viewport] ?? 480;
      const alt = `${screen} ${item.side} ${item.viewport}`;
      return [...new Set([item.gif ?? item.still, ...(steps ? item.steps : [])])].filter(Boolean)
        .map((file) => `<img width="${width}" alt="${alt}" src="${link(screen, file)}">`).join('<br>') + (item.mp4 ? `<br>[MP4](${link(screen, item.mp4)})` : '');
    };
    return [`**${screen}**`, '',
      ...(rows.length ? ['| | Before | After |', '| --- | --- | --- |', ...rows.map(([viewport, pair]) => `| ${TITLES[viewport] ?? viewport} | ${pair.map(cell).join(' | ')} |`), ''] : []),
      ...(text.before !== null || text.after !== null ? [...(command ? [`\`${command}\``, ''] : []),
        ...SIDES.filter((side) => text[side] !== null).flatMap((side) => [side === 'before' ? 'Before:' : 'After:', '', fence(text[side]), ''])] : []),
    ].join('\n');
  }).join('\n').trim();
}

/** Names and hashes of what an upload branch holds at a commit. */
const treeOf = (commit) => new Map(git(['ls-tree', '-z', commit], { trim: false }).split('\0').filter(Boolean).map((line) => {
  const [meta, name] = line.split('\t');
  return [name, meta.split(' ')[2]];
}));

export function publishCommand(config, names, options) {
  const branch = options.branch ?? git(['rev-parse', '--abbrev-ref', 'HEAD']);
  if (!branch || branch === 'HEAD' || branch.startsWith(PREFIX)) throw new UserError('Switch to the branch of the pull request first, or give --branch <name>.');
  const screens = collect(names);
  if (!screens.length) throw new UserError('There is no proof yet. Make some with `shot`, `prove` or `add`.');
  const now = captureState(config);
  for (const { screen, captures } of screens) for (const item of captures.filter((capture) => capture.side === 'after')) {
    const old = Object.keys(now).filter((file) => item.state?.[file] !== now[file]);
    if (old.length && !options.allowOld) {
      throw new UserError(`The proof of ${screen} (${item.viewport}) is older than ${old.slice(0, 3).join(', ')}${old.length > 3 ? ` and ${old.length - 3} more` : ''}. Capture it again.`);
    }
    if (item.failed) throw new UserError(`The "after" of ${screen} (${item.viewport}) failed: ${item.failed}`);
  }
  const files = screens.flatMap(({ screen, dir, captures }) => captures.flatMap((item) =>
    [item.still, item.gif, item.mp4, ...(options.steps ? item.steps : [])].filter(Boolean).map((file) => ({ name: `${screen}--${file}`, path: join(dir, file) }))));
  if (!files.length) { console.log(renderMarkdown(screens, () => '')); return 0; }

  const slug = repoSlug();
  const ref = `${PREFIX}${branch}`;
  const url = (commit) => (screen, file) => `https://github.com/${slug}/raw/${commit}/${encodeURIComponent(`${screen}--${file}`)}`;
  if (options.dryRun) {
    console.log(`Would upload ${files.length} file(s) to ${ref}.\n\n${renderMarkdown(screens, url('0'.repeat(40)), options)}`);
    return 0;
  }
  const parent = tryGit(['fetch', '--quiet', 'origin', `refs/heads/${ref}`]) === null ? null : git(['rev-parse', 'FETCH_HEAD']);
  const tree = parent ? treeOf(parent) : new Map();
  for (const { name, path } of files) tree.set(name, git(['hash-object', '-w', '--no-filters', '--', path]));
  const previous = parent && tree.has('manifest.json') ? JSON.parse(git(['show', `${parent}:manifest.json`])) : { images: {} };
  const images = { ...previous.images };
  for (const { screen, captures } of screens) for (const { side, viewport, isNew, still, gif, state } of captures) {
    for (const file of [still, gif].filter(Boolean)) images[`${screen}--${file}`] = { screen, side, viewport, isNew, ...(side === 'after' ? { state } : {}) };
  }
  tree.set('manifest.json', git(['hash-object', '-w', '--stdin'], { input: JSON.stringify({ images }, null, 2) }));
  const treeSha = git(['mktree', '-z'], { input: [...tree].map(([name, blob]) => `100644 blob ${blob}\t${name}\0`).join('') });
  let commit = parent;
  if (!parent || git(['rev-parse', `${parent}^{tree}`]) !== treeSha) {
    commit = git(['commit-tree', treeSha, ...(parent ? ['-p', parent] : []), '-m', `Proof for ${branch}`]);
    git(['push', '--quiet', 'origin', `${commit}:refs/heads/${ref}`]);
  }
  console.error(`Uploaded ${files.length} file(s) to ${ref}. Everyone who can read this repository can see them. Put this in the pull request:\n`);
  console.log(renderMarkdown(screens, url(commit), options));
  return 0;
}

/** What is missing from a pull request. `held(commit)` gives the manifest of an upload, or null. */
export function gateProblems({ config, visible, body, held }) {
  const links = [...body.matchAll(/https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/raw\/([0-9a-f]{40})\/([^\s)"'<>]+)/g)].map(([, commit, name]) => ({ commit, name: decodeURIComponent(name) }));
  // Somebody dragged files into the description by hand. They load, and nothing says what they show.
  if (!links.length && /https:\/\/github\.com\/user-attachments\/|https:\/\/user-images\.githubusercontent\.com\//.test(body)) return { problems: [], note: 'Attached by hand: look at them yourself.' };
  const problems = [];
  const shown = [];
  for (const { commit, name } of links) {
    const manifest = held(commit);
    if (!manifest?.files.has(name)) problems.push(`The image ${name} does not exist in the uploads of this branch. Publish it again.`);
    else if (manifest.images[name]) shown.push(manifest.images[name]);
  }
  for (const viewport of config.proof.viewports) {
    const here = shown.filter((image) => image.viewport === viewport);
    const after = here.filter((image) => image.side === 'after');
    if (!after.length) { problems.push(`No "after" picture on ${viewport}.`); continue; }
    if (!after.some((image) => image.isNew) && !here.some((image) => image.side === 'before')) problems.push(`No "before" picture on ${viewport}. For a screen that did not exist, capture with --new.`);
    const old = visible.filter(({ file, blob }) => !after.some((image) => image.state?.[file] === blob)).map(({ file }) => file);
    if (old.length) problems.push(`The ${viewport} pictures are older than: ${old.slice(0, 5).join(', ')}${old.length > 5 ? ` and ${old.length - 5} more` : ''}.`);
  }
  return { problems };
}

/** The pull request rules that need the description and the labels. Reads the event GitHub Actions saved. */
export async function gateCommand(config) {
  const event = readJson(process.env.GITHUB_EVENT_PATH ?? '', null);
  const pull = event?.pull_request;
  if (!pull) { console.log('This is not a pull request event, so there is nothing to check.'); return 0; }
  const labels = new Set(pull.labels.map((label) => label.name));
  const base = `origin/${pull.base.ref}`;
  const problems = [];

  const { baselineGrowth } = await import('./rules.mjs');
  const grown = baselineGrowth(base);
  if (grown.length && !labels.has('allow-baseline-growth')) {
    problems.push(`The baseline of the rules went up:\n${grown.map((line) => `  ${line}`).join('\n')}\n  Fix the new use. Only a maintainer may accept it, with the label allow-baseline-growth.`);
  }

  const visible = visibleChanges(config, changedFiles(base, { committedOnly: true }).files).map((file) => ({ file, blob: tryGit(['rev-parse', `HEAD:${file}`]) ?? 'deleted' }));
  if (!visible.length) console.log('Nothing here changes what people see.');
  else if (labels.has('no-visual-change')) console.log('Label no-visual-change: no pictures needed.');
  else {
    const fetched = tryGit(['fetch', '--quiet', pull.head.repo?.full_name === pull.base.repo.full_name ? 'origin' : pull.head.repo?.clone_url ?? 'origin', `refs/heads/${PREFIX}${pull.head.ref}`]) !== null;
    const tip = fetched && git(['rev-parse', 'FETCH_HEAD']);
    const held = (commit) => {
      if (!tip || tryGit(['merge-base', '--is-ancestor', commit, tip]) === null) return null;
      const files = treeOf(commit);
      return { files, images: files.has('manifest.json') ? JSON.parse(git(['show', `${commit}:manifest.json`])).images : {} };
    };
    const result = gateProblems({ config, visible, body: pull.body ?? '', held });
    if (result.note) console.log(result.note);
    if (result.problems.length) {
      problems.push(`${visible.length} changed file(s) decide what people see, for example ${visible[0].file}, and the proof is not complete:\n${result.problems.map((line) => `  ${line}`).join('\n')}
  Capture with \`node scripts/agent.mjs shot\` or \`prove\`, then \`publish\`, and put its output in the description.
  If nothing looks different, add the label no-visual-change.`);
    }
  }
  if (problems.length) { console.error(problems.join('\n\n')); return 1; }
  console.log('The pull request shows what it has to.');
  return 0;
}

/** Deletes the uploads of pull requests that closed long ago. Runs on a schedule, with gh. */
export function sweepProofCommand(_config, { days = '90', dryRun }) {
  const slug = process.env.GITHUB_REPOSITORY ?? repoSlug();
  const gh = (args) => execFileSync('gh', ['api', ...args], { encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
  const limit = Date.now() - Number(days) * 86_400_000;
  const refs = gh([`repos/${slug}/git/matching-refs/heads/${PREFIX}`, '--paginate', '--jq', '.[] | .ref + " " + .object.sha']).split('\n').filter(Boolean).map((line) => line.split(' '));
  for (const [ref, commit] of refs) {
    const branch = ref.slice(`refs/heads/${PREFIX}`.length);
    const pulls = JSON.parse(gh([`repos/${slug}/pulls?state=all&per_page=100&head=${encodeURIComponent(`${slug.split('/')[0]}:${branch}`)}`]));
    const last = pulls.some((pull) => pull.state === 'open') ? Infinity
      : Math.max(Date.parse(gh([`repos/${slug}/git/commits/${commit}`, '--jq', '.committer.date']).trim()), ...pulls.map((pull) => Date.parse(pull.closed_at)));
    if (last > limit) { console.log(`Kept ${PREFIX}${branch}`); continue; }
    if (!dryRun) gh(['-X', 'DELETE', `repos/${slug}/git/refs/heads/${PREFIX}${branch}`]);
    console.log(`${dryRun ? 'Would delete' : 'Deleted'} ${PREFIX}${branch}`);
  }
  return 0;
}
