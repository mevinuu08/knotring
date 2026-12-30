// Makes the pictures in README.md, in docs/: the moving banner, the buttons and the wooden signs.
// The banner's frames are joined by Python with Pillow. Run it only to change the pictures; --stills leaves the moving banner alone.
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { launch } from './browsers.js';
const root = new URL('../', import.meta.url), data = (f, type) => `data:${type};base64,${readFileSync(new URL(f, root)).toString('base64')}`;
const wood = data('site/wood.webp', 'image/webp'), LEAF = '<svg viewBox="0 0 40 60"><path d="M20 58C4 44 2 22 20 2c18 20 16 42 0 56Z"/><path class="vein" d="M20 58V16m0 16 8-8m-8 18 9-9M20 30l-8-8m8 20-9-9"/></svg>';
const PLANK = '#e2b878 repeating-linear-gradient(181.4deg, transparent 0 6px, #a8733f2e 6px 7px, transparent 7px 16px, #a8733f1f 16px 18px)';
let seed = 11; const random = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };

const css = `
@font-face{font-family:T;src:url(${data('src/ui/fonts/title.woff2', 'font/woff2')})}@font-face{font-family:B;src:url(${data('src/ui/fonts/text.woff2', 'font/woff2')});font-weight:400 700}
*{box-sizing:border-box;margin:0;padding:0}body{background:transparent;font:18px/1.5 B;color:#f3f1e6;width:max-content}body>*{margin-bottom:70px!important}.t{font-family:T;font-weight:400;letter-spacing:-.015em;line-height:1.05}svg{fill:#7fa565;stroke:none;display:block}.vein{fill:none;stroke:#15231b88;stroke-width:1.5}
.w{display:grid;place-items:center;background:#2a1a0e;color:#f1d6a4;font-family:T;line-height:1;border-radius:52% 48% 45% 55%/48% 55% 45% 52%}
#banner{position:relative;width:880px;height:440px;background:#15231b;border-radius:34px 28px 36px 30px;overflow:hidden}#banner .say{position:absolute;left:48px;top:50%;translate:0 -50%;width:420px;z-index:2}#banner .t{font-size:58px}#banner p{font-size:20px;color:#dfe4d6;margin-top:20px;line-height:1.45}.name{display:flex;align-items:center;gap:12px;font:400 24px/1 T;margin-bottom:26px}.name img{width:38px}
.disc{position:absolute;left:432px;top:-24px;width:490px}.disc>img{width:100%;display:block}.knot{position:absolute;display:flex;align-items:center;height:0}.knot i{width:52px;height:50px;border:3px solid #c23a22;border-radius:52% 48% 45% 55%/48% 55% 45% 52%;flex:none;margin-left:-26px}.knot b{margin-left:8px;padding:7px 13px;background:#15231b;font-weight:600;font-size:15px;line-height:1.2;border-radius:16px 13px 17px 14px;white-space:nowrap}.k3{flex-direction:row-reverse;translate:-100% 0;margin-left:26px}.k3 i{margin:0}.k3 b{margin:0 8px 0 0}
.drop{position:absolute;width:24px;top:-60px}
@keyframes grow{from{scale:.1;rotate:-60deg;opacity:0}25%{opacity:1}}@keyframes pop{from{opacity:0;scale:.4}}@keyframes go{to{scale:.1;rotate:40deg;opacity:0}}@keyframes hide{to{opacity:0}}@keyframes fall{from{transform:translate(0,0) rotate(0)}to{transform:translate(var(--x),560px) rotate(300deg)}}
.disc{animation:grow 1900ms cubic-bezier(.16,.9,.25,1) both,go 500ms 9000ms ease-in forwards}.knot{animation:pop 420ms cubic-bezier(.3,1.6,.5,1) both,hide 200ms 8800ms forwards}.k1{animation-delay:1700ms,8800ms}.k2{animation-delay:2050ms,8800ms}.k3{animation-delay:2400ms,8800ms}.drop{animation:fall 3400ms linear both}
.plank{display:flex;align-items:center;justify-content:center;gap:12px;width:880px;height:58px;color:#2a1a0e;background:${PLANK};border-radius:22px 18px 24px 19px/19px 23px 18px 22px;font-size:19px}.plank .t{font-size:24px}
.pill{display:grid;width:max-content;place-items:center;height:56px;padding:0 28px;font-weight:650;border-radius:30px 24px 32px 26px/26px 32px 24px 30px;background:#f0b357;color:#1d1408}.pill.dark{background:#26553a;color:#f8f8f3}
#tool{position:relative;width:880px;height:560px;border-radius:30px 36px 28px 34px;background:#dde6cc;overflow:hidden}#tool .pc{position:absolute;left:44px;top:52px;width:690px;padding:9px;background:#0b130e;border-radius:20px;rotate:-1.6deg;box-shadow:0 34px 50px -26px #15231bb0}#tool .pc img{width:100%;border-radius:12px;display:block}#tool .ph{position:absolute;right:46px;top:70px;width:236px;height:455px;padding:8px;background:#0b130e;border-radius:36px;rotate:3deg;box-shadow:0 34px 50px -22px #15231bd0}#tool .ph img{width:100%;height:100%;object-fit:cover;object-position:top;border-radius:29px;display:block}#tool svg{position:absolute;fill:#3f7048}
#proof{width:880px;padding:46px 48px 42px;background:#15231b;border-radius:36px 28px 34px 30px}#proof .grove{display:grid;grid-template-columns:repeat(24,1fr);gap:11px 0}#proof .grove i{width:16px;height:25px;justify-self:center;background:#55784d;border-radius:0 100% 0 100%/0 70% 0 70%}#proof .grove i.hot{background:#f0b357}#proof .nums{display:grid;grid-template-columns:1fr 1.25fr 1fr;gap:34px;margin-top:38px}#proof .t{font-size:47px;color:#f0b357;white-space:nowrap}#proof p{font-size:17px;line-height:1.4;margin-top:8px;color:#dfe4d6}
#vine{width:880px;height:112px;padding-top:0;position:relative}#vine>svg{position:absolute}#vine .stem{fill:none;stroke:#6d9150;stroke-width:4;stroke-linecap:round;left:0;top:24px}
#sign{display:flex;align-items:center;gap:30px;width:880px;height:210px;padding:0 48px;color:#2a1a0e;background:${PLANK};border-radius:52px 40px 56px 42px/42px 54px 40px 52px}#sign .w{width:92px;height:88px;font-size:48px;flex:none}#sign .t{font-size:55px;white-space:nowrap}#sign em{margin-left:auto;font-style:normal;font-weight:650;padding:13px 22px;border:2px solid;border-radius:28px 23px 30px 25px;white-space:nowrap}`;
const knot = (k, x, y, t) => `<div class="knot ${k}" style="left:${x}%;top:${y}%"><i></i><b>${t}</b></div>`;
const html = `<style>${css}</style>
<div id="banner"><div class="say"><div class="name"><img src="${data('site/icon.svg', 'image/svg+xml')}">Knotring</div><div class="t">What did that update really change?</div><p>Browser extensions update themselves silently. See the difference in plain words.</p></div>
<div class="disc"><img src="${wood}">${knot('k1', 33.3, 26, 'It runs text as code')}${knot('k2', 20, 58.6, 'The named author changed')}${knot('k3', 67.1, 77.7, 'It removes safety settings')}</div>
${[[440, 0, 60], [600, 500, -70], [835, 250, -50], [500, 1100, 40]].map(([x, d, to]) => `<div class="drop" style="left:${x}px;--x:${to}px;animation-delay:${d}ms">${LEAF}</div>`).join('')}</div>
<div class="plank" id="plank"><span class="w" style="width:34px;height:32px;font-size:18px">W</span><span>Built with <span class="t">Webbinger Team</span></span><span>→</span></div>
<div class="pill" id="compare">Compare two versions</div><div class="pill dark" id="website">See the website</div><div class="pill dark" id="download">Download</div>
<div id="tool"><div class="pc"><img src="${data('site/computer.webp', 'image/webp')}"></div><div class="ph"><img src="${data('site/phone.webp', 'image/webp')}"></div><div style="position:absolute;left:300px;bottom:46px;rotate:70deg;width:44px">${LEAF}</div><div style="position:absolute;left:40px;bottom:34px;rotate:-30deg;width:34px">${LEAF}</div></div>
<div id="proof"><div class="grove">${Array.from({ length: 167 }, (_, i) => `<i ${[19, 48, 77, 101, 128, 155].includes(i) ? 'class="hot"' : ''} style="rotate:${(random() * 120 - 60).toFixed(0)}deg;scale:${(0.82 + random() * 0.3).toFixed(2)}"></i>`).join('')}</div><div class="nums"><div><div class="t">6 of 167</div><p>ordinary updates were marked “worth a look”</p></div><div><div class="t">299 of 301</div><p>tricks hidden in real extensions were marked “worth a look”</p></div><div><div class="t">51 of 51</div><p>changes planted in imitated attacks were found</p></div></div></div>
<div id="vine"><svg class="stem" width="880" height="74" viewBox="0 0 880 74"><path d="M12 40C110 8 190 8 290 38S470 66 590 36 780 10 868 38"/></svg>${[[96, 17, 40], [205, 14, 145], [318, 42, 30], [430, 53, 150], [548, 46, 25], [662, 22, 140], [776, 19, 40]].map(([x, y, r]) => `<svg viewBox="0 0 40 60" width="22" height="33" style="left:${x - 11}px;top:${y - 9}px;rotate:${r}deg;transform-origin:50% 100%;fill:#6d9150"><path d="M20 58C4 44 2 22 20 2c18 20 16 42 0 56Z"/></svg>`).join('')}</div>
<div id="sign"><span class="w">W</span><div><div style="font-size:19px">Built with</div><div class="t">Webbinger Team</div></div><em>See their work →</em></div>`;

const browser = await launch('chromium'), dir = mkdtempSync(path.join(tmpdir(), 'knotring-'));
const tab = await browser.newPage({ viewport: { width: 1000, height: 900 }, deviceScaleFactor: 2 });
await tab.setContent(html); await tab.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.images].map((i) => i.decode())); for (const a of document.getAnimations()) a.pause(); });
const at = (ms) => tab.evaluate((ms) => { for (const a of document.getAnimations()) a.currentTime = ms; }, ms);
const shot = async (id, file) => { const png = path.join(dir, `${file}.png`); await tab.locator(`#${id}`).screenshot({ path: png, omitBackground: true }); return png; };
const todo = { stills: [], frames: [] };
await at(8000);
for (const [id, file] of [['banner', 'banner-still'], ['plank', 'webbinger'], ['compare', 'button-compare'], ['website', 'button-website'], ['download', 'button-download'], ['tool', 'tool'], ['proof', 'results'], ['vine', 'vine'], ['sign', 'webbinger-sign']]) todo.stills.push([await shot(id, file), new URL(`docs/${file}.webp`, root).pathname]);
const times = [...Array.from({ length: 68 }, (_, i) => i * 66), ...Array.from({ length: 11 }, (_, i) => 8800 + i * 70)];
if (!process.argv.includes('--stills')) for (const [i, t] of times.entries()) { await at(t); todo.frames.push([await shot('banner', `f${i}`), i === 67 ? 5200 : 66]); }
await browser.close();
writeFileSync(path.join(dir, 'todo.json'), JSON.stringify({ ...todo, out: new URL('docs/banner.webp', root).pathname }));
execFileSync('python3', ['-c', `
import json,sys
from PIL import Image
t=json.load(open(sys.argv[1]))
for a,b in t['stills']: Image.open(a).save(b,quality=86,method=6)
if not t['frames']: sys.exit()
f=[Image.open(p).convert('RGBA').resize((1320,660),Image.LANCZOS) for p,_ in t['frames']]
f[0].save(t['out'],save_all=True,append_images=f[1:],duration=[d for _,d in t['frames']],loop=0,quality=68,method=3)
`, path.join(dir, 'todo.json')], { stdio: 'inherit' });
rmSync(dir, { recursive: true });
