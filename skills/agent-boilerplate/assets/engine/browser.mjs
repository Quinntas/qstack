// `shot` photographs one page and can record it; `audit` opens them all. Both use the app that `up` started.
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { appState, appUrl } from './app.mjs';
import { makeClip } from './clip.mjs';
import { layoutFindings, showPointer } from './layout.mjs';
import { AGENT_DIR, fixRoute, quote, readJson, ROOT, runCommand, UserError, WORK } from './lib.mjs';
import { captureState, PROOF_DIR, safeName } from './proof.mjs';

export const VIEWPORTS = {
  desktop: { viewport: { width: 1440, height: 900 } },
  tablet: { viewport: { width: 820, height: 1180 }, hasTouch: true },
  mobile: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 },
};
/** The page broke, or the flow threw: that can prove a bug. COULD_NOT_LOOK proves nothing. */
export const PAGE_FAILED = 1;
export const COULD_NOT_LOOK = 2;

async function loadChromium(config) {
  const homes = [process.env.UI_PROOF_RUNTIME, ...['.claude', '.agents', '.gemini/config'].map((dir) => join(homedir(), dir, 'tools/ui-proof'))].filter(Boolean);
  for (const from of [resolve(ROOT, config.app?.playwright ?? '.'), ROOT, ...homes]) {
    for (const name of ['playwright', '@playwright/test', 'playwright-core']) {
      try { return createRequire(join(from, 'package.json'))(name).chromium; } catch { /* look in the next place */ }
    }
  }
  throw new UserError('Playwright is not installed. Add `playwright` to this repository and run `npx playwright install chromium`, or install the qstack browser tools.');
}

export async function openBrowser(config) {
  const chromium = await loadChromium(config);
  try {
    return await chromium.launch({ args: config.app?.browserArgs ?? [] });
  } catch (error) {
    throw new UserError(`Chromium did not start. Run \`npx playwright install chromium\`.\n${error.message.split('\n')[0]}`);
  }
}

/** Signs in once for each user and keeps the session, so that a recording does not start at the login form. */
async function sessionOf(browser, config, baseURL, user) {
  if (!config.app?.login) return undefined;
  const file = join(WORK, 'app', `session-${safeName(user ?? 'default')}.json`);
  const started = appState()?.startedAt;
  const saved = readJson(file, null);
  if (saved && saved.startedAt === started) return saved.session;
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  try {
    const { default: login } = await import(pathToFileURL(resolve(AGENT_DIR, config.app.login)).href);
    await login({ page, baseURL, user });
    const session = await context.storageState();
    mkdirSync(join(WORK, 'app'), { recursive: true });
    writeFileSync(file, JSON.stringify({ startedAt: started, session }));
    return session;
  } catch (error) {
    throw new UserError(`Could not sign in${user ? ` as ${user}` : ''}: ${error.message}`);
  } finally { await context.close(); }
}

export function findPage(config, target) {
  const pages = config.app?.pages ?? [];
  const found = pages.find((page) => page.name.toLowerCase() === target.toLowerCase());
  if (found) return found;
  const path = fixRoute(target);
  if (path.startsWith('/')) return pages.find((page) => page.path === path) ?? { name: safeName(path.slice(1)) || 'home', path };
  throw new UserError(`No page "${target}". Give a path such as /settings, or one of: ${pages.map((page) => page.name).join(', ') || 'none yet'}`);
}

/** Opens a page and returns what went wrong on it. `during(page)` runs once it has loaded. */
async function visit(browser, config, { page: entry, viewport, user, theme, video, baseURL, during }) {
  const session = await sessionOf(browser, config, baseURL, user ?? entry.as);
  const context = await browser.newContext({
    baseURL, ...VIEWPORTS[viewport], colorScheme: theme ?? 'light', storageState: session, ...config.app?.context,
    ...(video ? { recordVideo: { dir: video, size: VIEWPORTS[viewport].viewport } } : {}),
  });
  const opened = Date.now();
  const errors = [];
  const result = { errors, findings: [], code: 0, reason: '' };
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(`exception: ${error.message}`));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(`console: ${message.text().slice(0, 300)}`); });
  page.on('response', (response) => { if (response.status() >= 500) errors.push(`${response.status()} ${response.url()}`); });
  if (video) await page.addInitScript(showPointer);
  const settle = async () => {
    await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
    await page.evaluate(() => Promise.all([document.fonts.ready,
      ...document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => {}))])).catch(() => {});
  };
  const fail = (code, reason) => { if (!result.code) Object.assign(result, { code, reason }); };
  try {
    const response = await page.goto(entry.path, { waitUntil: 'load', timeout: 60_000 });
    await settle();
    const landed = new URL(page.url()).pathname;
    if (response && response.status() >= 400) fail(response.status() >= 500 ? PAGE_FAILED : COULD_NOT_LOOK, `the page answered ${response.status()}`);
    else if (landed !== new URL(entry.path, baseURL).pathname && !entry.redirects) fail(COULD_NOT_LOOK, `the app went to ${landed} instead`);
    result.findings.push(...await page.evaluate(layoutFindings, { touch: Boolean(VIEWPORTS[viewport].hasTouch) }));
    result.ready = (Date.now() - opened) / 1000;
    if (!result.code) await during?.({ page, settle, result, fail });
  } catch (error) { fail(COULD_NOT_LOOK, error.message.split('\n')[0]); }
  const exception = errors.find((error) => error.startsWith('exception'));
  if (exception) fail(PAGE_FAILED, exception);
  result.page = page;
  result.close = async () => { await context.close(); return video ? page.video()?.path() : undefined; };
  return result;
}

const uniqueFindings = (findings) => [...new Map(findings.map((item) => [`${item.kind} ${item.element}`, item])).values()];

export async function shotCommand(config, targets, options) {
  if (!targets.length) throw new UserError('Name a page: node scripts/agent.mjs shot home [--flow flow.mjs] [--video] [--before]');
  const side = options.before ? 'before' : 'after';
  const viewports = options.viewport ? options.viewport.split(',') : config.proof.viewports;
  const unknown = viewports.find((name) => !VIEWPORTS[name]);
  if (unknown && !config.app?.shotCommand) throw new UserError(`No viewport "${unknown}". Use: ${Object.keys(VIEWPORTS).join(', ')}`);
  const out = (screen) => { const dir = join(options.out ? resolve(options.out) : PROOF_DIR, screen); mkdirSync(dir, { recursive: true }); return dir; };
  const record = (dir, name, data) => writeFileSync(join(dir, `${name}.json`), JSON.stringify({ side, isNew: Boolean(options.new), state: captureState(config), at: new Date().toISOString(), ...data }, null, 2));

  // An app that is not a web page takes its own pictures.
  if (config.app?.shotCommand) {
    let code = 0;
    for (const target of targets) for (const viewport of viewports) {
      const dir = out(safeName(options.name ?? target));
      const file = join(dir, `${side}-${viewport}.png`);
      const result = await runCommand(config.app.shotCommand.replaceAll('{name}', quote(target)).replaceAll('{viewport}', viewport).replaceAll('{file}', quote(file)), { echo: true });
      if (result.code || !existsSync(file)) { console.error(`No picture of ${target}.`); code = COULD_NOT_LOOK; continue; }
      record(dir, `${side}-${viewport}`, { screen: target, viewport });
      console.log(file);
    }
    return code;
  }

  const baseURL = options.url ?? appUrl(config);
  const flow = options.flow && (await import(pathToFileURL(resolve(options.flow)).href)).default;
  const pages = targets.map((target) => findPage(config, target));
  const browser = await openBrowser(config);
  let worst = 0;
  try {
    for (const entry of pages) for (const viewport of viewports) {
      const screen = safeName(options.name ?? entry.name);
      const dir = out(screen);
      const name = `${side}-${viewport}`;
      for (const old of readdirSync(dir).filter((file) => file.startsWith(`${name}.`) || file.startsWith(`${name}--`))) rmSync(join(dir, old));
      const video = options.video ? join(tmpdir(), `agent-video-${process.pid}`) : undefined;
      let steps = 0;
      const result = await visit(browser, config, {
        page: entry, viewport, user: options.as, theme: options.theme, video, baseURL,
        during: async ({ page, settle, result: current, fail }) => {
          if (!flow) return;
          const look = async () => current.findings.push(...await page.evaluate(layoutFindings, { touch: Boolean(VIEWPORTS[viewport].hasTouch) }));
          try {
            await flow({
              page, settle, baseURL, viewport, mobile: viewport === 'mobile', audit: look,
              step: async (title) => { await settle(); await page.screenshot({ path: join(dir, `${name}--${String(++steps).padStart(2, '0')}-${safeName(title)}.png`) }); },
            });
            await settle();
            await look();
          } catch (error) { fail(PAGE_FAILED, `the flow failed: ${error.message}`); }
        },
      });
      const file = join(dir, `${name}.png`);
      await result.page.screenshot({ path: file, fullPage: Boolean(options.full) }).catch(() => {});
      const recorded = await result.close();
      record(dir, name, {
        screen, viewport, path: entry.path, failed: result.reason || undefined,
        errors: [...new Set(result.errors)], findings: uniqueFindings(result.findings),
      });
      console.log(`${result.code ? 'FAILED' : 'ok    '} ${entry.name} ${viewport}  ${file}`);
      if (result.reason) console.log(`       ${result.reason}`);
      for (const error of new Set(result.errors)) console.log(`       ${error}`);
      for (const item of uniqueFindings(result.findings)) console.log(`       ${item.kind}: ${item.element}: ${item.detail}`);
      if (recorded) {
        // The picture still counts when the recording does not make a clip.
        try {
          const clip = makeClip(recorded, join(dir, name), config.proof.clip, Math.max(0, (result.ready ?? 0) - 0.5));
          console.log(`       clip: ${clip.gif} (${clip.seconds.toFixed(1)}s)`);
        } catch (error) {
          if (!(error instanceof UserError)) throw error;
          console.log(`       NO CLIP: ${error.message}`);
        }
      }
      if (video) rmSync(video, { recursive: true, force: true });
      worst = Math.max(worst, result.code);
    }
  } finally { await browser.close(); }
  console.log('\nOpen every picture and look at it before you use it as proof.');
  return worst;
}

const AUDIT_BASELINE = join(AGENT_DIR, 'audit-baseline.json');
/** Numbers change from run to run, so they are not part of what identifies a finding. */
export const findingKey = ({ page, kind, element, viewport }) => `${page} | ${viewport} | ${kind} | ${element.replace(/\d+/g, '#')}`;

/** Opens every page on every viewport. `onlyNew` lists what the baseline does not know. */
export async function audit(config, { viewports = config.proof.viewports, names = [], concurrency = 4, url } = {}) {
  const baseURL = url ?? appUrl(config);
  const pages = names.length ? names.map((name) => findPage(config, name)) : config.app?.pages ?? [];
  if (!pages.length) throw new UserError('`app.pages` in scripts/agent/config.mjs is empty, so there is nothing to open.');
  const browser = await openBrowser(config);
  const queue = pages.flatMap((page) => [page.as ?? [undefined]].flat().flatMap((user) => viewports.map((viewport) => ({ page, user, viewport }))));
  const found = [];
  const total = queue.length;
  try {
    // One sign-in for each user before the pages open side by side.
    for (const user of new Set(queue.map((item) => item.user))) await sessionOf(browser, config, baseURL, user);
    await Promise.all(Array.from({ length: concurrency }, async () => {
      while (queue.length) {
        const { page, user, viewport } = queue.shift();
        const result = await visit(browser, config, { page, user, viewport, baseURL });
        const at = { page: page.name, path: page.path, user, viewport };
        if (result.code) found.push({ ...at, kind: result.code === PAGE_FAILED ? 'page-error' : 'not-opened', element: result.reason, detail: '' });
        for (const item of uniqueFindings(result.findings)) found.push({ ...at, ...item });
        await result.close();
      }
    }));
  } finally { await browser.close(); }
  const known = new Set(readJson(AUDIT_BASELINE, []));
  return { total, found, onlyNew: found.filter((item) => !known.has(findingKey(item))) };
}

export async function auditCommand(config, names, options) {
  const { total, found, onlyNew } = await audit(config, { names, viewports: options.viewport?.split(','), url: options.url });
  mkdirSync(WORK, { recursive: true });
  writeFileSync(join(WORK, 'audit.json'), JSON.stringify(found, null, 2));
  if (options.write) {
    // A page that broke or did not open is never "known".
    const keep = found.filter((item) => !['page-error', 'not-opened', 'blank'].includes(item.kind));
    writeFileSync(AUDIT_BASELINE, `${JSON.stringify([...new Set(keep.map(findingKey))].sort(), null, 2)}\n`);
    console.log(`Baseline written with ${keep.length} finding(s).`);
    return found.length > keep.length ? 1 : 0;
  }
  for (const item of onlyNew) console.log(`${item.page} ${item.viewport}  ${item.kind}: ${item.element}${item.detail ? `: ${item.detail}` : ''}`);
  console.log(`\nOpened ${total} page(s). ${onlyNew.length} new finding(s), ${found.length - onlyNew.length} already known.`);
  return onlyNew.length ? 1 : 0;
}
