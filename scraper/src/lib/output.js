import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const OUTPUT_DIR = path.resolve(process.env.OUTPUT_DIR ?? path.join(here, '..', '..', 'data'));

/** Write JSON atomically (temp file + rename) so readers never see a half-written file. */
export async function writeJson(fileName, value) {
  await fs.mkdir(OUTPUT_DIR, { recursive: true });
  const target = path.join(OUTPUT_DIR, fileName);
  const temp = `${target}.${process.pid}.tmp`;
  await fs.writeFile(temp, JSON.stringify(value, null, 2));
  await fs.rename(temp, target);
  return target;
}

export async function readJson(fileName, fallback) {
  try {
    return JSON.parse(await fs.readFile(path.join(OUTPUT_DIR, fileName), 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return fallback;
    throw err;
  }
}
