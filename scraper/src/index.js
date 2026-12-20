// One-off run: `npm run scrape` (everything) or `npm run scrape -- mutual-funds etfs`.
import { OUTPUT_DIR } from './lib/output.js';
import { runScrapers } from './runner.js';

try {
  const { ok, failed } = await runScrapers(process.argv.slice(2));
  console.info(`\nDone: ${ok} succeeded, ${failed} failed. Output: ${OUTPUT_DIR}`);
  process.exitCode = failed ? 1 : 0;
} catch (err) {
  console.error(err.message);
  process.exitCode = 2;
}
