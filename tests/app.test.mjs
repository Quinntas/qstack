// These start a real server, a real browser and real git pushes to a local folder.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { ENGINE, makeRepo } from './helpers.mjs';

const { movesIn, partsToKeep } = await import(pathToFileURL(join(ENGINE, 'clip.mjs')).href);
const { verdict } = await import(pathToFileURL(join(ENGINE, 'prove.mjs')).href);
const ffmpeg = spawnSync('ffmpeg', ['-version']).status === 0;

const SERVER = `import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
const page = readFileSync('src/page.html', 'utf8');
createServer((request, response) => {
  if (request.url === '/env') return response.end(JSON.stringify({ leaked: process.env.PROD_DATABASE_URL ?? null, own: process.env.DATABASE_URL }));
  if (request.url === '/broken') { response.statusCode = 500; return response.end('<h1>Broken</h1>'); }
  response.setHeader('content-type', 'text/html');
  response.end(page);
}).listen(process.env.PORT, '127.0.0.1');
`;
const PAGE = `<!doctype html><meta name="viewport" content="width=device-width"><title>Shop</title>
<style>body{margin:0;font:16px sans-serif;height:900px}button{min-width:120px;height:48px;margin:20px}#box{width:80px;height:80px;background:#c30;position:relative;left:0;transition:left .5s}</style>
<h1>Shop</h1><button onclick="document.querySelector('#count').textContent = 'Items: 0'; document.querySelector('#box').style.left='200px'">Add</button><p id="count">Items: 0</p><div id="box"></div>`;
const FIXED = PAGE.replace("textContent = 'Items: 0'", "textContent = 'Items: 1'");
const FLOW = `export default async ({ page, step }) => {
  await page.getByRole('button', { name: 'Add' }).click();
  await step('added');
  const text = await page.locator('#count').textContent();
  if (text !== 'Items: 1') throw new Error('the counter says ' + text);
};`;
const CONFIG = `{ base: 'origin/main', sources: ['src/**'], instructions: { maxWords: 1600 }, proof: { visible: ['src/page.html'] }, app: {
  env: { DATABASE_URL: 'postgres://localhost/{checkout}' }, services: [{ name: 'web', command: 'node src/server.mjs' }], seed: { many: 'node -e "console.log(1)"' },
  pages: [{ name: 'home', path: '/' , source: 'src/page.html' }], routeFiles: 'src/*.html', timeoutSeconds: 20 } }`;
const shop = (t, config = CONFIG) => makeRepo(t, { 'src/server.mjs': SERVER, 'src/page.html': PAGE }, { tier: 'runnable', config });
const address = (output) => output.match(/http:\/\/127\.0\.0\.1:\d+/)[0];

test('the app runs without the credentials of the shell, and stops', async (t) => {
  const repo = shop(t);
  const up = await repo.agent(['up'], { env: { PROD_DATABASE_URL: 'the real one' } });
  assert.equal(up.code, 0, up.output);
  const env = await (await fetch(`${address(up.output)}/env`)).json();
  assert.equal(env.leaked, null);
  assert.match(env.own, /^postgres:\/\/localhost\/[0-9a-f]{8}$/);
  assert.equal((await repo.agent(['status'])).code, 0);
  assert.equal((await repo.agent(['seed', 'many'])).code, 0);
  assert.equal((await repo.agent(['down'])).code, 0);
  await assert.rejects(fetch(address(up.output)));
  assert.equal((await repo.agent(['status'])).code, 1);
});

test('an app that cannot start shows its log and leaves nothing behind', async (t) => {
  const repo = shop(t, CONFIG.replace('node src/server.mjs', 'node src/missing.mjs'));
  const up = await repo.agent(['up']);
  assert.equal(up.code, 2);
  assert.match(up.output, /web stopped while starting[\s\S]*missing\.mjs/);
  assert.equal((await repo.agent(['status'])).code, 1);
});

test('a route that nobody named is reported', async (t) => {
  const repo = shop(t);
  assert.equal((await repo.agent(['pages'])).code, 0);
  repo.write('src/cart.html', '<h1>Cart</h1>');
  assert.match((await repo.agent(['pages'])).output, /src\/cart\.html {2}is in no entry/);
});

test('audit finds what layout breaks, and the baseline keeps what was there', async (t) => {
  const repo = shop(t, CONFIG.replace("source: 'src/page.html' }", "source: 'src/page.html' }, { name: 'broken', path: '/broken' }"));
  repo.write('src/page.html', `${PAGE}<button style="position:absolute;left:300px;top:200px;width:30px;min-width:0;height:30px;margin:0" aria-label="Close">x</button><div style="width:900px;height:5px"></div>
<button style="position:absolute;left:0;top:300px">Under</button><div style="position:absolute;left:0;top:300px;width:200px;height:90px;background:#fff">Over</div>`);
  await repo.agent(['up']);
  const first = await repo.agent(['audit']);
  assert.equal(first.code, 1);
  for (const line of [/home mobile {2}page-overflow/, /home mobile {2}touch-target: button "Close": 30x30px/, /home desktop {2}covered: button "Under"/, /broken desktop {2}page-error: the page answered 500/]) assert.match(first.output, line);
  assert.doesNotMatch(first.output, /desktop {2}(page-overflow|touch-target)/);
  assert.equal((await repo.agent(['audit', '--write'])).code, 1, 'a broken page is never accepted');
  const again = await repo.agent(['audit', 'home']);
  assert.equal(again.code, 0, again.output);
});

test('a fix is proved, published, accepted by CI, and refused once the code moves on', async (t) => {
  const repo = shop(t);
  await repo.settle();
  repo.git('checkout', '-q', '-b', 'fix/counter');
  const flow = join(repo.home, 'flow.mjs');
  writeFileSync(flow, FLOW);
  const useless = await repo.agent(['prove', 'home', '--flow', flow, '--viewport', 'desktop']);
  assert.equal(useless.code, 1);
  assert.match(useless.output, /NOT PROVED: your change still fails/);

  repo.write('src/page.html', FIXED);
  const proved = await repo.agent(['prove', 'home', '--flow', flow, '--name', 'counter', ...(ffmpeg ? ['--video'] : [])]);
  assert.equal(proved.code, 0, proved.output);
  assert.match(proved.output, /the counter says Items: 0/);
  const proof = (file) => join(repo.dir, '.agent-work/proof/counter', file);
  for (const file of ['before-desktop.png', 'after-desktop.png', 'before-mobile.png', 'after-mobile--01-added.png']) assert.ok(existsSync(proof(file)), file);
  if (ffmpeg) assert.ok(statSync(proof('after-desktop.gif')).size < 1_500_000);
  assert.equal(repo.git('worktree', 'list').split('\n').length, 1);

  repo.commit('Count the items');
  const published = await repo.agent(['publish', 'counter']);
  assert.equal(published.code, 0, published.output);
  assert.match(published.output, /\| Phone \| <img[^|]+before-mobile[^|]+\| <img[^|]+after-mobile/);
  assert.match(repo.git('ls-remote', 'origin'), /refs\/heads\/pr-assets\/fix\/counter/);

  const event = join(repo.home, 'event.json');
  const gate = async (body, labels = []) => {
    const full = { full_name: 'acme/shop' };
    writeFileSync(event, JSON.stringify({ pull_request: { body, labels: labels.map((name) => ({ name })), base: { ref: 'main', repo: full }, head: { ref: 'fix/counter', repo: full } } }));
    return repo.agent(['gate'], { env: { GITHUB_EVENT_PATH: event } });
  };
  assert.equal((await gate(published.output)).code, 0);
  assert.match((await gate('Tests pass.')).output, /No "after" picture on desktop/);
  assert.equal((await gate('Tests pass.', ['no-visual-change'])).code, 0);
  assert.match((await gate(published.output.replaceAll('before-mobile', 'made-up'))).output, /does not exist[\s\S]*No "before" picture on mobile/);
  repo.write('src/page.html', FIXED.replace('Shop</h1>', 'Store</h1>'));
  repo.commit('Rename it');
  assert.match((await gate(published.output)).output, /older than: src\/page\.html/);
  assert.match((await repo.agent(['publish', 'counter'])).output, /is older than src\/page\.html/);
});

test('an app that started before the last edit is no proof', async (t) => {
  const repo = shop(t);
  await repo.agent(['up']);
  repo.write('src/page.html', FIXED);
  const shot = await repo.agent(['shot', 'home']);
  assert.equal(shot.code, 2);
  assert.match(shot.output, /from before your last edit/);
});

test('a command is proved by its output before and after', async (t) => {
  const repo = makeRepo(t, { 'sum.mjs': 'console.log(2 - 2); process.exit(1);\n' }, { config: "{ base: 'origin/main' }" });
  await repo.settle();
  repo.git('checkout', '-q', '-b', 'fix/sum');
  repo.write('sum.mjs', 'console.log(2 + 2);\n');
  assert.equal((await repo.agent(['prove', '--run', 'node sum.mjs', '--name', 'sum'])).code, 0);
  assert.match((await repo.agent(['publish'])).output, /`node sum\.mjs`[\s\S]*Before:[\s\S]*0\n\(exit code 1\)[\s\S]*After:[\s\S]*4\n\(exit code 0\)/);
});

test('what counts as proof', () => {
  assert.equal(verdict(1, 0), 0);
  assert.equal(verdict(0, 0), 1);
  assert.equal(verdict(1, 1), 1);
  assert.equal(verdict(2, 0), 2, 'a page that did not open shows no bug');
  assert.equal(verdict(0, 0, { compare: true }), 0);
});

test('a clip keeps the movement and a pause after it', () => {
  const report = ['frame:0 pts_time:0', 'lavfi.signalstats.YMAX=3', 'frame:1 pts_time:2.0', 'lavfi.signalstats.YMAX=90', 'frame:2 pts_time:9', 'lavfi.signalstats.YMAX=200'].join('\n');
  assert.deepEqual(movesIn(report), [2, 9]);
  assert.deepEqual(partsToKeep([2, 9], 9.2), [[1.7, 2.6], [8.7, 9.2]]);
});
