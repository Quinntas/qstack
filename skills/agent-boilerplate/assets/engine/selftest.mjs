// A guard nobody saw fail may check nothing. This breaks each one on purpose, without writing to the repository.
import { overLimit } from './instructions.mjs';
import { selftestRules } from './rules.mjs';
import { findSecrets } from './secrets.mjs';

export function selftestCommand(config) {
  const planted = `const key = "${['ghp', 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8'].join('_')}";`;
  const results = [
    { id: 'secrets', ok: findSecrets(planted).length === 1 && !findSecrets('const key = process.env.KEY;').length, note: 'a planted token' },
    { id: 'instructions', ok: overLimit('word '.repeat(config.instructions.maxWords + 1), config.instructions.maxWords) > 0, note: `over ${config.instructions.maxWords} words` },
    ...selftestRules(config),
  ];
  console.log('| Guard | Broken on purpose |\n| --- | --- |');
  for (const { id, ok, note } of results) console.log(`| ${id} | ${ok ? 'caught' : 'NOT CAUGHT'}: ${note} |`);
  const missed = results.filter((result) => !result.ok);
  if (missed.length) console.error(`\n${missed.length} guard(s) do not work: ${missed.map(({ id }) => id).join(', ')}`);
  return missed.length ? 1 : 0;
}
