// Long-running service: scrapes once at startup, then on a fixed interval.
// SCRAPE_INTERVAL_HOURS (default 24). For production, an OS scheduler (cron,
// Windows Task Scheduler) calling `npm run scrape` is usually more robust.
import { runScrapers } from './runner.js';

const intervalHours = Number(process.env.SCRAPE_INTERVAL_HOURS ?? 24);
if (!(intervalHours > 0)) {
  console.error(`Invalid SCRAPE_INTERVAL_HOURS: ${process.env.SCRAPE_INTERVAL_HOURS}`);
  process.exit(2);
}

let running = false;

async function tick() {
  if (running) {
    console.warn('Previous run still in progress; skipping this one');
    return;
  }
  running = true;
  console.info(`\n[${new Date().toISOString()}] Scrape started`);
  try {
    const { ok, failed } = await runScrapers();
    console.info(`[${new Date().toISOString()}] Scrape finished: ${ok} ok, ${failed} failed`);
  } catch (err) {
    console.error('Scrape crashed:', err);
  } finally {
    running = false;
  }
}

await tick();
const timer = setInterval(tick, intervalHours * 60 * 60 * 1000);
console.info(`Next run in ${intervalHours} h. Press Ctrl+C to stop.`);

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    clearInterval(timer);
    process.exit(0);
  });
}
