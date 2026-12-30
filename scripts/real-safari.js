// For a throw-away Mac only, such as GitHub's: lets Apple's own tools build a real app with a
// Safari extension, installs it in /Applications, and checks that the finished program finds
// it and explains its update. Usage: node scripts/real-safari.js PROGRAM
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, cpSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { ATTACKS } from '../test/samples.js';

const APP = 'Knotring Sample', installed = `/Applications/${APP}.app`;
if (process.platform !== 'darwin' || !process.env.CI) throw new Error('Only for a throw-away Mac: it puts an app into /Applications.');
if (existsSync(installed)) throw new Error(`${installed} is already there.`);
const program = path.resolve(process.argv[2]), work = mkdtempSync(path.join(tmpdir(), 'knotring-safari-')), home = path.join(work, 'home');
mkdirSync(home);
const run = (file, args, env = {}) => { try { return execFileSync(file, args, { encoding: 'utf8', env: { ...process.env, ...env }, maxBuffer: 1e8, stdio: ['ignore', 'pipe', 'pipe'] }); } catch (error) { throw new Error(`${path.basename(file)} ${args[0]} failed\n${`${error.stdout}`.split('\n').filter((l) => /error:/i.test(l)).join('\n')}\n${`${error.stderr}`.slice(-3000)}`); } };
const knotring = (...args) => run(program, args, { HOME: home });
const sample = ATTACKS['lens tool: safety headers removed, code from a server'];

function build(which, version) {
  const source = path.join(work, which), project = path.join(work, `${which}-project`), out = path.join(work, `${which}-built`);
  for (const [name, v] of Object.entries(sample[which])) { const f = path.join(source, name); mkdirSync(path.dirname(f), { recursive: true }); writeFileSync(f, typeof v === 'object' && !(v instanceof Uint8Array) ? JSON.stringify(v) : v); }
  run('xcrun', ['safari-web-extension-converter', source, '--project-location', project, '--app-name', APP, '--bundle-identifier', 'com.example.Knotring-Sample', '--macos-only', '--copy-resources', '--no-open', '--no-prompt', '--force']);
  const file = run('find', [project, '-name', '*.xcodeproj', '-maxdepth', '3']).trim().split('\n')[0];
  run('xcodebuild', ['-project', file, '-scheme', APP, '-configuration', 'Release', '-derivedDataPath', out, `MARKETING_VERSION=${version}`, 'CODE_SIGNING_ALLOWED=NO', 'ONLY_ACTIVE_ARCH=YES', 'build']);
  return path.join(out, 'Build', 'Products', 'Release', `${APP}.app`);
}
try {
  const empty = JSON.parse(knotring('check', '--json'));
  console.log('Before:', JSON.stringify(empty));
  assert.deepEqual([empty.first, empty.problems], [[], []]);
  cpSync(build('old', '3.0'), installed, { recursive: true, verbatimSymlinks: true });
  const inside = path.join(installed, 'Contents', 'PlugIns');
  for (const e of readdirSync(inside)) console.log(run('find', [path.join(inside, e), '-maxdepth', '3']), run('file', [path.join(inside, e, 'Contents', 'Info.plist')]));
  const first = JSON.parse(knotring('check', '--json'));
  console.log('First look:', JSON.stringify(first));
  assert.deepEqual(first.first.map((f) => [f.name, f.version, f.browser]), [['Lens Tool', '3.0', 'Safari']]); assert.deepEqual(first.problems, []);
  rmSync(installed, { recursive: true });
  cpSync(build('new', '3.1'), installed, { recursive: true, verbatimSymlinks: true });
  const second = JSON.parse(knotring('check', '--json'));
  console.log('After the update:', JSON.stringify(second));
  assert.deepEqual(second.updates.map((u) => [u.name, u.from, u.to, u.level]), [['Lens Tool', '3.0', '3.1', 3]]);
  console.log(knotring('show', '1'));
  console.log('ok: a real Safari extension is found and its update is explained');
} finally { rmSync(installed, { recursive: true, force: true }); rmSync(work, { recursive: true, force: true }); }
