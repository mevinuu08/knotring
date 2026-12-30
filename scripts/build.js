// Builds dist/page.html (the whole app in one file, with no outside requests).
// With --program it also builds the desktop program for the system it runs on.
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, rmSync, statSync, existsSync, realpathSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { NAME, COMMAND } from '../src/name.js';

const at = (p) => new URL('../' + p, import.meta.url);
const bundle = async (entry, define = {}) => (await build({ entryPoints: [fileURLToPath(at(entry))], bundle: true, minify: true, write: false, format: 'iife', target: ['es2022', 'safari16.4'], charset: 'utf8', legalComments: 'none', define })).outputFiles[0].text.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--').trim();
const font = (name, family, weight) => `@font-face{font-family:'${family}';font-weight:${weight};font-display:swap;src:url(data:font/woff2;base64,${readFileSync(at(`src/ui/fonts/${name}.woff2`)).toString('base64')}) format('woff2')}`;

// The licences of everything inside the page. They travel with it, because people pass the page on.
const licences = () => [[NAME, 'LICENSE'], ['acorn (reads JavaScript)', 'node_modules/acorn/LICENSE'], ['Young Serif and Hanken Grotesk (the fonts)', 'src/ui/fonts/OFL.txt']]
  .map(([name, file]) => `${'='.repeat(70)}\n${name}\n${'='.repeat(70)}\n\n${readFileSync(at(file), 'utf8').trim()}\n`).join('\n');

export async function buildPage() {
  const worker = await bundle('src/ui/worker.js');
  const script = await bundle('src/ui/app.js', { 'globalThis.__WORKER__': JSON.stringify(worker), 'globalThis.__WOOD__': JSON.stringify(`data:image/webp;base64,${readFileSync(at('src/ui/wood.webp')).toString('base64')}`) });
  const style = font('text', 'Hanken Grotesk', '400 700') + font('title', 'Young Serif', '400') + readFileSync(at('src/ui/style.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s*\n\s*/g, ' ');
  const hash = (t) => `'sha256-${createHash('sha256').update(t).digest('base64')}'`;
  const policy = ["default-src 'none'", `script-src ${hash(script)}`, 'worker-src blob:', `style-src ${hash(style)}`, 'font-src data:', 'img-src data:', "connect-src 'none'", "base-uri 'none'", "form-action 'none'", "require-trusted-types-for 'script'", 'trusted-types worker'].join('; ');
  const icon = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><path fill="#4a3424" d="M33 2c17 0 30 13 29 31S48 62 31 62 2 49 2 31 16 2 33 2Z"/><path fill="#a9cb74" d="M33 6c14 0 25 11 25 26S46 58 31 58 6 47 6 32 18 6 33 6Z"/><path fill="#e6c79a" stroke="#7a5230" stroke-width="2" d="M32 15c10 0 17 8 17 17s-7 17-17 17-18-7-18-17 8-17 18-17Z"/><path fill="none" stroke="#7a5230" stroke-width="2" d="M31 24c6 0 9 4 9 8s-4 9-9 9-8-4-8-9 3-8 8-8Z"/><circle cx="51" cy="22" r="7" fill="#b8274a"/></svg>')}`;
  const fill = { policy, name: NAME, icon, style, script };
  return readFileSync(at('src/ui/page.html'), 'utf8').replace(/\{\{(\w+)\}\}/g, (_, k) => fill[k]).trimEnd() + `\n<!--\n${licences().replace(/--+/g, (m) => '- '.repeat(m.length).trim())}-->\n`;
}

if (import.meta.main ?? process.argv[1]?.endsWith('build.js')) {
  const page = await buildPage();
  mkdirSync(at('dist'), { recursive: true });
  writeFileSync(at('dist/page.html'), page);
  console.log(`dist/page.html, ${(page.length / 1024).toFixed(0)} KB`);
  if (process.argv.includes('--program')) await buildProgram(page);
}

/** Node.js for Windows is signed by its makers. Adding our program breaks that signature, so the file must not claim to have it. */
function dropSignature(file) {
  const bytes = readFileSync(file), optional = bytes.readUInt32LE(60) + 24;
  if (bytes.readUInt16LE(optional) !== 0x20b) throw new Error('This is not a 64-bit Windows program.');
  bytes.fill(0, optional + 112 + 4 * 8, optional + 112 + 5 * 8); // the entry that points to the signature
  writeFileSync(file, bytes);
}

/** One file that holds Node.js, the program and the page, so nothing else has to be installed. */
async function buildProgram(page) {
  const pack = async (entry, define) => (await build({ entryPoints: [fileURLToPath(at(entry))], bundle: true, minify: true, write: false, platform: 'node', format: 'cjs', target: 'node20', define: { 'import.meta.url': 'undefined', ...define }, legalComments: 'none' })).outputFiles[0].text;
  const reader = await pack('src/desktop/pool.js', {});
  const code = await pack('bin/knotring.js', { 'globalThis.__PAGE__': JSON.stringify(page), 'globalThis.__WORKER_CODE__': JSON.stringify(reader), 'globalThis.__STANDALONE__': 'true' });
  const node = ['LICENSE', '../LICENSE'].map((f) => path.join(path.dirname(realpathSync(process.execPath)), f)).find(existsSync);
  if (!node) throw new Error('The licence of Node.js was not found next to it. It has to go with the program.');
  writeFileSync(at('dist/LICENSES.txt'), `${licences()}\n${'='.repeat(70)}\nNode.js (runs the program)\n${'='.repeat(70)}\n\n${readFileSync(node, 'utf8').trim()}\n`);
  const main = fileURLToPath(at('dist/program.cjs')), config = fileURLToPath(at('dist/program.json'));
  const system = { win32: 'windows', darwin: 'mac', linux: 'linux' }[process.platform] ?? process.platform;
  const output = fileURLToPath(at(`dist/${COMMAND}-${system}-${process.arch}${process.platform === 'win32' ? '.exe' : ''}`));
  writeFileSync(main, code);
  writeFileSync(config, JSON.stringify({ main, output, disableExperimentalSEAWarning: true }));
  rmSync(output, { force: true });
  execFileSync(process.execPath, [`--build-sea=${config}`], { stdio: 'inherit' });
  if (process.platform === 'win32') dropSignature(output);
  if (process.platform === 'darwin') execFileSync('codesign', ['--sign', '-', '--force', output], { stdio: 'inherit' }); // a local signature; Mac still warns about an unknown developer
  rmSync(main); rmSync(config);
  console.log(`${output}, ${(statSync(output).size / 1e6).toFixed(0)} MB`);
}
