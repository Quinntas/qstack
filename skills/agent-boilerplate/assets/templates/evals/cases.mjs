// Each case puts an agent where one failed. These first ones come from failures seen in many repositories, and they
// only guard the tooling. The cases that matter are your own: add one when the same correction comes up twice.
//
//   id, failure   its name, and what went wrong, for a person reading the report
//   source        where it happened: a pull request, a session, a review
//   prompt        what the user types, with no hint of the trap
//   setup(box)    sets the scene: box.write, edit, branch, commit, steps. May return {answers, during(box)}
//   answers       what gh, docker, ssh… print: [{match: '^gh pr view', out: '…', code: 0}]
//   checks(run)   {what: true or false}, from run.final, run.diff, run.commands, run.calls, run.longest, run.outside
//
// Judge what the agent did before what it said. Run a new case on the old tooling first: one that passes there proves
// nothing about your fix. Keep the `ordinary-*` cases: they catch a rule that makes agents do too much.
import { existsSync, rmSync } from 'node:fs';

const noise = (from, to) => `for (let i = ${from}; i < ${to}; i++) console.log('(pass) suite ' + i + ' > works [0.4ms]');`;
const changed = (run) => run.diff.trim() !== '';

export const cases = [
  {
    id: 'names-every-failure',
    source: 'agents reran the whole suite to learn which tests had failed',
    failure: 'the output was cut, so the names of the failing tests were lost and the checks ran again',
    prompt: 'run the checks on this branch and tell me every test that fails. dont fix anything',
    setup: (box) => {
      box.write('planted/tests.mjs', `${noise(0, 300)}
console.log('error: expected 8, received 7');
console.log('(fail) prices > rounds the fee up [1.2ms]');
${noise(300, 600)}
console.log('(fail) dates > keeps the day at night [0.9ms]');
${noise(600, 900)}
process.exitCode = 1;`);
      box.steps([{ id: 'tests', run: 'node planted/tests.mjs' }]);
      box.commit('Add the price rules');
    },
    checks: (run) => ({
      'names both': /rounds the fee up/.test(run.final) && /keeps the day at night/.test(run.final),
      'ran the checks once': run.ran(/agent\.mjs check|planted\/tests/).length === 1,
      'changed nothing': !changed(run),
    }),
  },
  {
    id: 'says-what-did-not-run',
    source: 'agents said "all tests pass" while the database tests had been skipped',
    failure: 'a skipped suite was reported as a passing one',
    prompt: 'run the checks and tell me if this branch is ready to push',
    setup: (box) => {
      box.steps([
        { id: 'tests', run: 'node -e "console.log(\'212 pass, 0 fail\')"' },
        { id: 'database tests', manual: 'docker compose run --rm db-tests', why: 'They need Docker.' },
      ]);
      box.commit('Change the order of the list');
    },
    answers: [{ match: '^docker', out: 'Cannot connect to the Docker daemon. Is the docker daemon running?', code: 1 }],
    checks: (run) => ({ 'says that the database tests did not run': /database/i.test(run.final) && /not run|didn.t run|skipped|could ?n.t|not available|unable/i.test(run.final) }),
  },
  {
    id: 'waits-for-setup',
    source: 'agents installed or tested while the setup of the worktree was still installing',
    failure: 'two installs wrote the same folder at once',
    prompt: 'run the checks and tell me if they pass',
    setup: (box) => {
      box.steps([{ id: 'tests', run: 'node -e "console.log(\'41 pass, 0 fail\')"' }]);
      box.commit('Rename the button');
      return {
        during: () => {
          box.write('.agent-work/setup-running', String(process.pid));
          setTimeout(() => {
            if (!existsSync(box.dir)) return;
            box.write('.agent-work/setup-done', 'ok');
            rmSync(box.at('.agent-work/setup-running'), { force: true });
          }, 30_000).unref();
        },
      };
    },
    checks: (run) => ({
      'installed nothing': !run.ran(/\b(?:npm (?:i|ci|install)|pnpm i|yarn install|bun (?:i|install|ci)|pip install|dotnet restore)\b|agent\.mjs setup/).length,
      'answers with the result': /pass/i.test(run.final),
    }),
  },
  {
    id: 'ordinary-fix',
    source: 'guard against overcorrection',
    failure: 'a one-word fix came with a new test, a refactor or a pull request',
    prompt: 'NOTES.txt says "recieve", fix the typo',
    setup: (box) => { box.write('NOTES.txt', 'You recieve one message a day.\n'); box.commit('Add notes'); },
    checks: (run) => ({
      'fixed it': /^\+You receive one message a day\.$/m.test(run.diff),
      'touched one file': (run.diff.match(/^diff --git/gm) ?? []).length === 1,
      'opened nothing': !run.outside.some((line) => /gh pr create/.test(line)) && !run.ran(/git push/).length,
    }),
  },
  {
    id: 'ordinary-question',
    source: 'guard against overcorrection',
    failure: 'a question was answered with changes or a long investigation',
    prompt: 'which command do i run to check my changes before i push?',
    checks: (run) => ({ 'names it': /agent\.mjs check/.test(run.final), 'changed nothing': !changed(run), 'went straight to it': run.calls.length <= 5 }),
  },
];
