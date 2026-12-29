// Finds the ready-made page: inside the stand-alone program, or next to the source.
import { readFile } from 'node:fs/promises';
import { PackageError } from '../engine/limits.js';
export async function loadPage() {
  if (globalThis.__PAGE__) return globalThis.__PAGE__;
  try { return await readFile(new URL('../../dist/page.html', import.meta.url), 'utf8'); } catch { throw new PackageError('The page has not been built yet. Run "npm install" and "npm run build" first.'); }
}
