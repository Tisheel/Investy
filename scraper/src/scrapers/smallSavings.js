import fs from 'node:fs/promises';

const CONFIG_URL = new URL('../config/small-savings.json', import.meta.url);

export default {
  id: 'small-savings',
  description: 'Government small savings schemes: PPF, SSY, SCSS, NSC, KVP, MIS, post office TD/RD',
  async run() {
    const config = JSON.parse(await fs.readFile(CONFIG_URL, 'utf8'));
    const today = new Date().toISOString().slice(0, 10);
    const warnings = [];
    if (today > config.effectiveTo) {
      warnings.push(
        `Rates are for ${config.effectiveFrom} to ${config.effectiveTo} and may be out of date. ` +
          'Update src/config/small-savings.json from the latest Finance Ministry notification.',
      );
    }
    return {
      records: config.schemes.map((s) => ({
        ...s,
        effectiveFrom: config.effectiveFrom,
        effectiveTo: config.effectiveTo,
      })),
      asOf: config.effectiveFrom,
      sources: [config.notification],
      warnings,
    };
  },
};
