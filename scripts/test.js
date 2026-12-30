// Runs every check, the independent parts at the same time.
import { spawn } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { available } from './browsers.js';
const files = readdirSync('test').filter((f) => f.endsWith('.test.js')).map((f) => `test/${f}`);
const node = (name, args, env = {}) => ({ name, args: ['--test', '--test-reporter=tap', ...args], env });
for (const script of ['scripts/build.js', 'scripts/site.js']) await new Promise((done) => spawn(process.execPath, [script], { stdio: 'inherit' }).on('close', done));
const engines = ['chromium', 'firefox', 'webkit'].filter((e) => available(e) || console.log(`skipped  page in ${e}: not installed`));
const jobs = [node('engine, watcher, server, command line', ['--test-concurrency=2', ...files]), ...engines.map((e) => node(`page in ${e}`, ['test/page.browser.js'], { ENGINE: e }))];
// Only the failed parts of the test output.
const failures = (out) => out.split(/^# Subtest: /m).filter((part) => /^not ok/m.test(part)).map((part) => part.slice(0, 1500)).join('\n') || out.slice(-2000);
const start = Date.now();
const results = await Promise.all(jobs.map(({ name, args, env }) => new Promise((done) => {
  const child = spawn(process.execPath, args, { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ...env } });
  let out = '';
  child.stdout.on('data', (d) => { out += d; }); child.stderr.on('data', (d) => { out += d; });
  child.on('close', (code) => { console.log(`${code ? 'FAILED' : 'ok'}  ${name}: ${/# pass (\d+)/.exec(out)?.[1]} passed, ${/# fail (\d+)/.exec(out)?.[1]} failed`); if (code) console.log(failures(out)); done(code); });
})));
console.log(`${((Date.now() - start) / 1000).toFixed(1)} s`);
process.exit(results.some(Boolean) ? 1 : 0);
