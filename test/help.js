import '../src/desktop/open.js';
import { openPackage, takeSnapshot, compare } from '../src/engine/index.js';
import { zip } from './pack.js';
export const snap = async (files, label = 'x.zip') => takeSnapshot(await openPackage(files instanceof Uint8Array ? files : zip(files), label));
export const report = async (a, b) => compare(await snap(a), await snap(b));
export const codes = (r, min = 1) => r.findings.filter((f) => f.level >= min).map((f) => f.code);
