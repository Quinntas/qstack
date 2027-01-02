// Answers for a program an eval must not really run, from the `answers` of the case: {match, out, code}.
import { appendFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const [name, ...args] = process.argv.slice(2);
const line = [name, ...args].join(' ');
const home = process.env.EVAL_HOME;
appendFileSync(join(home, 'calls.jsonl'), `${JSON.stringify(line)}\n`);
const answer = JSON.parse(readFileSync(join(home, 'answers.json'), 'utf8')).find(({ match }) => new RegExp(match).test(line));
if (answer) {
  console.log(answer.out ?? '');
  process.exitCode = answer.code ?? 0;
} else {
  console.error(`${name} is not available on this machine.`);
  process.exitCode = 1;
}
