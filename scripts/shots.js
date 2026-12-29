// Takes pictures of the page in light and dark, on phone and desktop sizes.
// Needs a Chromium: set CHROMIUM to its path, or have Playwright's copy installed.
import { chromium } from 'playwright-core';
import { mkdirSync, readdirSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

export function findChromium() {
  if (process.env.CHROMIUM) return process.env.CHROMIUM;
  const root = path.join(homedir(), '.cache/ms-playwright');
  for (const d of existsSync(root) ? readdirSync(root).sort().reverse() : []) for (const f of ['chrome-linux/headless_shell', 'chrome-linux/chrome', 'chrome-headless-shell-linux-arm64/chrome-headless-shell', 'chrome-headless-shell-linux64/chrome-headless-shell', 'chrome-linux64/chrome']) if (existsSync(path.join(root, d, f))) return path.join(root, d, f);
  return undefined;
}
if (import.meta.main ?? process.argv[1]?.endsWith('shots.js')) {
  mkdirSync('shots', { recursive: true });
  const browser = await chromium.launch({ executablePath: findChromium() });
  const page = 'file://' + path.resolve('dist/page.html');
  await Promise.all(['light', 'dark'].flatMap((colorScheme) => [['phone', 390, 844], ['desktop', 1360, 850]].map(async ([name, width, height]) => {
    const context = await browser.newContext({ colorScheme, viewport: { width, height }, deviceScaleFactor: 1 });
    const tab = await context.newPage();
    const errors = [];
    tab.on('pageerror', (e) => errors.push(e.message)); tab.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await tab.goto(page);
    await tab.screenshot({ path: `shots/compare-${name}-${colorScheme}.png`, fullPage: true });
    await tab.getByRole('button', { name: 'See an example' }).click();
    await tab.getByRole('heading', { level: 1, name: /worth a look/ }).waitFor();
    await tab.waitForTimeout(500);
    await tab.screenshot({ path: `shots/report-${name}-${colorScheme}.png`, fullPage: true });
    const wide = await tab.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    console.log(name, colorScheme, errors.length ? errors : 'no errors', wide > 0 ? `TOO WIDE by ${wide}` : 'fits');
    await context.close();
  })));
  await browser.close();
}
