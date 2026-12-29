import test from 'node:test';
import assert from 'node:assert/strict';
import { Pool } from '../src/desktop/pool.js';

test('one reading thread answers again and again', { timeout: 20_000 }, async () => {
  const pool = new Pool(1);
  const big = (i) => `fetch("https://site${i}.invalid/");\n${'// filler line for a big script\n'.repeat(2500)}`;
  const results = await Promise.all([1, 2, 3, 4].map((i) => pool.study(big(i), `h${i}`)));
  results.forEach((r, i) => assert.ok(JSON.stringify(r.facts).includes(`site${i + 1}.invalid`)));
  assert.equal(pool.all.size, 1);
  await pool.close();
});
test('an identical script is read once', async () => {
  const pool = new Pool(1);
  assert.equal(pool.study('alert(1)', 'same'), pool.study('alert(1)', 'same'));
  await pool.close();
});
test('a closed pool can be used again', async () => {
  const pool = new Pool(1), big = `eval(name);\n${'// filler line for a big script\n'.repeat(2500)}`;
  await pool.study(big); await pool.close(); assert.equal(pool.all.size, 0);
  assert.ok((await pool.study(big)).facts.length); await pool.close();
});
