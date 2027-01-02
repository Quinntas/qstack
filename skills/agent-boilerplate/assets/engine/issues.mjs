// `sweep` opens every page of the running app and files one issue for each new defect. The fingerprint in the issue
// body keeps it to one per defect, across viewports and across runs. It reports; it never blocks and never fixes.
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { audit } from './browser.mjs';
import { repoSlug, sha } from './lib.mjs';

const LABEL = 'sweep';
const MOST = 15;
const fingerprint = ({ page, kind, element }) => sha(`${page}|${kind}|${element.replace(/https?:\/\/[^/\s]+/g, '').replace(/\d+/g, '#')}`).slice(0, 16);

/** One entry for each defect, with every viewport and user that saw it. */
export function group(findings) {
  const groups = new Map();
  for (const item of findings) {
    const id = fingerprint(item);
    const known = groups.get(id) ?? { id, ...item, seen: [] };
    known.seen.push([item.viewport, item.user].filter(Boolean).join(' as '));
    groups.set(id, known);
  }
  return [...groups.values()];
}

/** 'file' for a new defect, 'again' when its issue was fixed and it is back, 'skip' when it is open or was dismissed. */
export function decide(defect, issues) {
  const same = issues.filter((issue) => issue.body?.includes(`<!-- sweep:${defect.id} -->`));
  if (same.some((issue) => issue.state === 'open' || issue.state_reason !== 'completed')) return { action: 'skip' };
  return same.length ? { action: 'again', issue: same[0].number } : { action: 'file' };
}

export async function sweepCommand(config, options) {
  const { total, onlyNew } = await audit(config, { url: options.url });
  const defects = group(onlyNew);
  const slug = process.env.GITHUB_REPOSITORY ?? repoSlug();
  const gh = (args, input) => execFileSync('gh', args, { encoding: 'utf8', input, windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
  const issues = defects.length ? JSON.parse(gh(['api', `repos/${slug}/issues?labels=${LABEL}&state=all&per_page=100`, '--paginate', '--slurp'])).flat() : [];
  const lines = [`Opened ${total} pages. ${defects.length} defect(s) that the baseline does not know.`];
  let filed = 0;
  for (const defect of defects) {
    const { action, issue } = decide(defect, issues);
    const title = `${defect.page}: ${defect.kind} at ${defect.element}`.slice(0, 120);
    if (action === 'skip') { lines.push(`- known: ${title}`); continue; }
    if (filed === MOST) { lines.push(`- not filed, over ${MOST} in one run: ${title}`); continue; }
    filed++;
    lines.push(`- ${options.dryRun ? 'would file' : 'filed'}: ${title}`);
    if (options.dryRun) continue;
    if (filed === 1) gh(['label', 'create', LABEL, '--repo', slug, '--force', '--description', 'Found by the automatic sweep', '--color', 'd4c5f9']);
    gh(['issue', 'create', '--repo', slug, '--title', title, '--label', LABEL, '--body-file', '-'], `The sweep opened \`${defect.path}\` and found this.

- What: ${defect.kind}. ${defect.element}${defect.detail ? `: ${defect.detail}` : ''}
- Where: ${defect.seen.join(', ')}
${issue ? `- It was fixed before, in #${issue}.\n` : ''}
To see it: \`node scripts/agent.mjs up\`, then \`node scripts/agent.mjs shot ${defect.page}\`.

Close this as **not planned** if it is no defect, and the sweep will not file it again.

<!-- sweep:${defect.id} -->
`);
  }
  console.log(lines.join('\n'));
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${lines.join('\n')}\n`);
  return 0;
}
