const { defineConfig } = require('@playwright/test');
module.exports = defineConfig({
  outputDir: '../output/offline/test-results',
  reporter: [
    ['line'],
    ['allure-playwright', { resultsDir: 'output/offline/test-results/allure-results' }],
  ],
  use: { offline: true, channel: process.env.QA_OFFLINE_CHANNEL || undefined },
});
