// Finds a browser engine for the page checks. CHROMIUM can point to any Chrome-like program;
// otherwise Playwright's own copies are used ("npx playwright-core install").
import * as playwright from 'playwright-core';
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

function find(engine) {
  if (engine === 'chromium' && process.env.CHROMIUM) return process.env.CHROMIUM;
  if (existsSync(playwright[engine].executablePath())) return playwright[engine].executablePath();
  const root = path.join(homedir(), '.cache/ms-playwright');
  if (engine === 'chromium' && existsSync(root)) for (const d of readdirSync(root).sort().reverse()) for (const inner of ['headless_shell', 'chrome-headless-shell', 'chrome'])
    for (const sub of existsSync(path.join(root, d)) ? readdirSync(path.join(root, d)) : []) { const f = path.join(root, d, sub, inner); if (/^chrom/.test(sub) && existsSync(f)) return f; }
  return null;
}
export const available = (engine) => { try { return !!find(engine); } catch { return false; } };
export const launch = (engine) => playwright[engine].launch({ executablePath: find(engine) });
