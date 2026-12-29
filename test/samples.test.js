import test from 'node:test';
import assert from 'node:assert/strict';
import { ATTACKS, ORDINARY } from './samples.js';
import { report } from './help.js';

for (const [name, { old, new: fresh, expect }] of Object.entries(ATTACKS)) test(`finds every planted change: ${name}`, async () => {
  const r = await report(old, fresh);
  assert.equal(r.level, 3);
  for (const [code, file, item] of expect) {
    const found = r.findings.filter((f) => f.code === code && f.evidence.some((e) => e.file === file) && (!item || f.items?.includes(item)));
    assert.ok(found.length, `${code} in ${file} was missed`);
    for (const f of found) assert.ok(f.title && f.why && f.before && f.evidence.every((e) => e.file), 'each finding needs words and evidence');
  }
});

for (const [name, { old, new: fresh }] of Object.entries(ORDINARY)) test(`stays quiet: ${name}`, async () => {
  const r = await report(old, fresh);
  assert.ok(r.level <= 1, JSON.stringify(r.findings.filter((f) => f.level > 1), null, 1));
});

test('going back to the clean version is not reported as new behaviour', async () => {
  for (const { old, new: fresh } of Object.values(ATTACKS)) {
    const r = await report(fresh, old);
    assert.deepEqual(r.findings.filter((f) => f.level === 3 && !f.code.startsWith('owner.')).map((f) => f.code), []);
    assert.ok(r.notes.some((n) => n.includes('wrong order')));
  }
});
