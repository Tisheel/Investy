import { readJson, writeJson } from './lib/output.js';
import { SCRAPERS } from './scrapers/index.js';

const MANIFEST = '_manifest.json';

/**
 * Run the selected scrapers (all if `ids` is empty) and write one JSON file each.
 * A failing scraper keeps its previous file untouched and is marked failed in
 * data/_manifest.json; the others still run.
 */
export async function runScrapers(ids = [], log = console) {
  const unknown = ids.filter((id) => !SCRAPERS.some((s) => s.id === id));
  if (unknown.length) {
    throw new Error(`Unknown scraper(s): ${unknown.join(', ')}. Available: ${SCRAPERS.map((s) => s.id).join(', ')}`);
  }
  const selected = ids.length ? SCRAPERS.filter((s) => ids.includes(s.id)) : SCRAPERS;
  const manifest = await readJson(MANIFEST, { datasets: {} });
  // Forget datasets whose scraper has been removed.
  for (const id of Object.keys(manifest.datasets)) {
    if (!SCRAPERS.some((s) => s.id === id)) delete manifest.datasets[id];
  }

  const results = await Promise.all(
    selected.map(async (scraper) => {
      const started = Date.now();
      const attemptedAt = new Date().toISOString();
      try {
        const { records, asOf, sources, warnings = [] } = await scraper.run();
        const file = `${scraper.id}.json`;
        await writeJson(file, {
          dataset: scraper.id,
          description: scraper.description,
          fetchedAt: attemptedAt,
          asOf,
          sources,
          warnings,
          count: records.length,
          records,
        });
        manifest.datasets[scraper.id] = {
          status: warnings.length ? 'ok_with_warnings' : 'ok',
          file,
          count: records.length,
          asOf,
          lastAttempt: attemptedAt,
          lastSuccess: attemptedAt,
          warnings,
        };
        log.info(`✔ ${scraper.id}: ${records.length} records (as of ${asOf}) in ${Date.now() - started} ms`);
        for (const w of warnings) log.warn(`  ⚠ ${w}`);
        return true;
      } catch (err) {
        manifest.datasets[scraper.id] = {
          ...manifest.datasets[scraper.id],
          status: 'failed',
          lastAttempt: attemptedAt,
          error: err.message,
        };
        log.error(`✘ ${scraper.id}: ${err.message}`);
        return false;
      }
    }),
  );

  manifest.updatedAt = new Date().toISOString();
  await writeJson(MANIFEST, manifest);
  return { ok: results.filter(Boolean).length, failed: results.filter((r) => !r).length };
}
