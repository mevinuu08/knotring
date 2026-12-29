// Runs every check at once. Real-extension checks run only if REAL points to a folder of them.
import { spawn } from 'node:child_process';
const jobs = [['tests', ['--test', '--test-reporter=dot', 'test/']]];
const start = Date.now();
const results = await Promise.all(jobs.map(([name, args]) => new Promise((done) => {
  const child = spawn(process.execPath, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  child.stdout.on('data', (d) => { out += d; }); child.stderr.on('data', (d) => { out += d; });
  child.on('close', (code) => { console.log(`${code ? 'FAILED' : 'ok'}  ${name}\n${out.trim()}`); done(code); });
})));
console.log(`${((Date.now() - start) / 1000).toFixed(1)} s`);
process.exit(results.some(Boolean) ? 1 : 0);
