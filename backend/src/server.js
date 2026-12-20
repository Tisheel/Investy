'use strict';

// Local secrets and settings (GEMINI_API_KEY, INVESTY_AI_PROVIDER, ...) from backend/.env, if present.
// Loaded before anything reads process.env. Variables already set in the shell win.
const path = require('path');
const fs = require('fs');
const envFile = path.join(__dirname, '..', '.env');
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

const { createApp } = require('./app');
const { loadMarketData } = require('./services/catalogue/marketData');

const PORT = Number(process.env.PORT) || 4000;

const marketData = loadMarketData();
for (const w of marketData.warnings) console.warn(`[data] ${w}`);

createApp({ marketData }).listen(PORT, () => {
  console.log(`INVESTY backend listening on http://localhost:${PORT}`);
  console.log(`Loaded datasets: ${marketData.sources().map((s) => `${s.dataset} (${s.asOf})`).join(', ')}`);
});
