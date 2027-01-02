// Runs the real app of this checkout with made-up data: `up`, `status`, `down`, `seed`, `pages`. Each checkout gets its
// own ports, so several agents can work at once. The app never sees your shell's credentials, only what the config sets.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { alive, CHECKOUT, killTree, readJson, repoFiles, ROOT, runCommand, sha, slash, startedAt, UserError, WORK } from './lib.mjs';

const DIR = join(WORK, 'app');
const STATE = join(DIR, 'state.json');
const logOf = (name) => join(DIR, `${name}.log`);
const pause = (ms) => new Promise((done) => { setTimeout(done, ms); });

const SAFE_ENV = /^(?:path|pathext|home|user|logname|shell|lang|lc_.*|term|tmpdir|temp|tmp|systemroot|systemdrive|windir|comspec|userprofile|username|homedrive|homepath|appdata|localappdata|programdata|programfiles.*|commonprogram.*|number_of_processors|processor_.*|os|bun_install|nvm_.*|volta_home|dotnet_.*|java_home|gopath|goroot|cargo_home|rustup_home|pnpm_home|virtual_env|docker_host|docker_config|docker_context|display|wayland_display|xdg_runtime_dir|ci)$/i;
export const safeEnv = (env = process.env, extra = []) =>
  Object.fromEntries(Object.entries(env).filter(([name]) => SAFE_ENV.test(name) || extra.includes(name)));

const free = (port) => new Promise((done) => {
  const server = createServer().once('error', () => done(false));
  server.listen(port, '127.0.0.1', () => server.close(() => done(true)));
});

async function pickPorts(services) {
  const ports = {};
  let next = 20000 + (Number.parseInt(CHECKOUT, 16) % 20000);
  for (const { name, port } of services) {
    if (port === false) continue;
    while (!(await free(next))) next++;
    ports[name] = next++;
  }
  return ports;
}

/** `{port:web}`, `{url:web}`, `{checkout}` and `{work}` in the config. */
export const fill = (text, ports) => String(text)
  .replace(/\{(port|url):([\w-]+)\}/g, (_, kind, name) => {
    if (!(name in ports)) throw new UserError(`The config uses {${kind}:${name}}, but no service with a port is called "${name}".`);
    return kind === 'port' ? ports[name] : `http://127.0.0.1:${ports[name]}`;
  })
  .replaceAll('{checkout}', CHECKOUT).replaceAll('{work}', slash(WORK));
const fillEnv = (env, ports) => Object.fromEntries(Object.entries(env ?? {}).map(([key, value]) => [key, fill(value, ports)]));

function appOf(config) {
  if (!config.app) throw new UserError('This repository has no `app` in scripts/agent/config.mjs.');
  return { services: [], before: [], after: [], down: [], seed: {}, ...config.app };
}

const running = (state) => Boolean(state) && alive(state.pid) && startedAt(state.pid) === state.stamp;
async function answers(url) {
  try { return (await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(5000) })).status < 500; } catch { return false; }
}

/** The running app, or null. */
export function appState() {
  const state = readJson(STATE, null);
  return running(state) ? state : null;
}

const sourcesNow = (config) => sha(repoFiles(config.sources).map((file) => `${file} ${sha(readFileSync(join(ROOT, file)))}`).join('\n'));
/** True when the code was edited since the app started and it does not pick up edits by itself. */
export const isOld = (config, state = appState()) => Boolean(state) && !config.app.reloads && state.sources !== sourcesNow(config);

/** The address of the service the pages are on. */
export function appUrl(config, state = appState()) {
  if (config.app?.externalUrl) return config.app.externalUrl;
  if (!state) throw new UserError('The app is not running. Start it with: node scripts/agent.mjs up');
  if (isOld(config, state)) throw new UserError('The app still runs the code from before your last edit. Run `down` and `up`, or set `app.reloads` if it picks up edits by itself.');
  const name = config.app.url ?? Object.keys(state.ports)[0];
  return `http://127.0.0.1:${state.ports[name]}`;
}

const tail = (name) => (existsSync(logOf(name)) ? readFileSync(logOf(name), 'utf8').split('\n').slice(-25).join('\n') : '(no log)');

async function commands(list, { label, ports, env }) {
  for (const command of list) {
    const line = fill(command, ports);
    console.log(`$ ${line}`);
    const { code, output } = await runCommand(line, { env });
    writeFileSync(logOf(label), output, { flag: 'a' });
    if (code) throw new UserError(`This command failed: ${line}\n${output.slice(-3000)}`);
  }
}

export async function upCommand(config) {
  const app = appOf(config);
  const old = appState();
  if (old) { console.log(`Already running.${isOld(config, old) ? ' It has the code from before your last edit: run `down` first.' : ''}`); return statusCommand(config); }
  rmSync(DIR, { recursive: true, force: true });
  mkdirSync(DIR, { recursive: true });
  const ports = await pickPorts(app.services);
  const env = fillEnv(app.env, ports);
  let pid;
  try {
    await commands(app.before, { label: 'before', ports, env });
    const plan = app.services.map((service) => ({
      name: service.name, cwd: join(ROOT, service.cwd ?? '.'), command: fill(service.command, ports), log: logOf(service.name),
      env: { ...safeEnv(process.env, app.passEnv), ...env, ...(ports[service.name] ? { PORT: String(ports[service.name]) } : {}), ...fillEnv(service.env, ports) },
    }));
    if (plan.length) {
      // One hidden parent for every service. Detaching each of them would open a terminal window on Windows.
      const child = spawn(process.execPath, [fileURLToPath(import.meta.url), 'supervise'], {
        cwd: ROOT, detached: true, windowsHide: true, stdio: ['pipe', 'ignore', 'ignore'],
      });
      child.stdin.end(JSON.stringify(plan));
      child.unref();
      pid = child.pid;
      writeFileSync(STATE, JSON.stringify({ pid, stamp: startedAt(pid), ports, sources: sourcesNow(config), startedAt: new Date().toISOString() }, null, 2));
    }
    const deadline = Date.now() + (app.timeoutSeconds ?? 120) * 1000;
    for (const service of app.services) {
      const url = ports[service.name] && service.ready !== false ? `http://127.0.0.1:${ports[service.name]}${service.ready ?? '/'}` : null;
      while (url && !(await answers(url))) {
        if (existsSync(`${logOf(service.name)}.exit`)) throw new UserError(`${service.name} stopped while starting.\n${tail(service.name)}`);
        if (Date.now() > deadline) throw new UserError(`${service.name} did not answer at ${url}.\n${tail(service.name)}`);
        await pause(250);
      }
      // Something else may answer on the port when ours failed to take it.
      if (existsSync(`${logOf(service.name)}.exit`)) throw new UserError(`${service.name} stopped.\n${tail(service.name)}`);
    }
    await commands(app.after, { label: 'after', ports, env });
  } catch (error) {
    killTree(pid);
    for (const command of app.down) await runCommand(fill(command, ports), { env });
    rmSync(STATE, { force: true });
    throw error;
  }
  return statusCommand(config);
}

export async function statusCommand(config) {
  const app = appOf(config);
  const state = appState();
  if (!state) { console.log('Not running.'); return 1; }
  let code = 0;
  for (const service of app.services) {
    const port = state.ports[service.name];
    const url = port && `http://127.0.0.1:${port}`;
    const ok = !existsSync(`${logOf(service.name)}.exit`) && (!url || service.ready === false || await answers(`${url}${service.ready ?? '/'}`));
    if (!ok) code = 1;
    console.log(`${ok ? 'ready  ' : 'STOPPED'}  ${service.name.padEnd(12)} ${url ?? ''}  log: .agent-work/app/${service.name}.log`);
  }
  if (app.notes) console.log(app.notes);
  return code;
}

export async function downCommand(config) {
  const app = appOf(config);
  const state = readJson(STATE, null);
  if (running(state)) killTree(state.pid);
  const ports = state?.ports ?? {};
  for (const command of state ? app.down : []) await runCommand(fill(command, ports), { env: fillEnv(app.env, ports), echo: true });
  rmSync(STATE, { force: true });
  console.log(state ? 'Stopped.' : 'Nothing was running.');
  return 0;
}

export async function seedCommand(config, names) {
  const app = appOf(config);
  if (!names.length) {
    console.log(Object.keys(app.seed).length ? `Scenarios: ${Object.keys(app.seed).join(', ')}` : 'The config has no `app.seed` scenarios.');
    return 0;
  }
  const state = appState();
  if (!state) throw new UserError('The app is not running. Start it with: node scripts/agent.mjs up');
  for (const name of names) {
    if (!app.seed[name]) throw new UserError(`No scenario "${name}". There are: ${Object.keys(app.seed).join(', ') || 'none'}`);
    await commands([app.seed[name]].flat(), { label: 'seed', ports: state.ports, env: fillEnv(app.env, state.ports) });
  }
  return 0;
}

/** The list of pages is the map agents, `shot` and `audit` share. It fails when a route is missing from it. */
export function pagesCommand(config, { quiet = false } = {}) {
  const { pages = [], routeFiles, routesWithoutPage = {} } = config.app ?? {};
  const routes = routeFiles ? repoFiles(routeFiles) : [];
  const named = new Set(pages.map((page) => page.source).filter(Boolean));
  const problems = [
    ...routes.filter((file) => !named.has(file) && !routesWithoutPage[file])
      .map((file) => `${file}  is in no entry of \`app.pages\`. Add it with a name people use, or to \`routesWithoutPage\` with the reason.`),
    ...[...named, ...Object.keys(routesWithoutPage)].filter((file) => !existsSync(join(ROOT, file))).map((file) => `${file}  is in the config and no longer exists.`),
  ];
  if (!quiet) for (const page of pages) console.log(`${page.name.padEnd(20)} ${page.path.padEnd(28)} ${page.what ?? ''}${page.source ? `  (${page.source})` : ''}`);
  if (problems.length) console.error(problems.join('\n'));
  return problems.length ? 1 : 0;
}

/** Keeps the services of `up` running after that command ends. It gets its plan on stdin. */
function supervise() {
  let text = '';
  process.stdin.on('data', (data) => { text += data; }).on('end', () => {
    for (const { name, cwd, command, env, log } of JSON.parse(text)) {
      const out = openSync(log, 'a');
      const child = spawn(command, { cwd, env, shell: true, windowsHide: true, stdio: ['ignore', out, out] });
      child.on('error', (error) => writeFileSync(`${log}.exit`, `${name}: ${error.message}`));
      child.on('exit', (code) => writeFileSync(`${log}.exit`, `${name} exited with ${code}`));
    }
  });
  setInterval(() => {}, 2 ** 30);
}
if (process.argv[2] === 'supervise' && process.argv[1] && slash(process.argv[1]) === slash(fileURLToPath(import.meta.url))) supervise();
