import { defineConfig, devices } from '@playwright/test';
import base from './playwright.config';

export default defineConfig({
  ...base,
  testMatch:
    /(?:audit-fixes|puzzle-identity|cache-metadata|session-metrics|audio-recovery|cat-motion|ux|starter-free|auto-x-backfill|haptics|touch-timing|slide-next-level|slide-followthrough|achievement-feedback)\.spec\.ts/,
  projects: [
    {
      name: 'webkit-portrait',
      use: {
        ...devices['iPhone 13'],
        launchOptions: { executablePath: undefined, args: [] },
      },
    },
    {
      name: 'webkit-landscape',
      use: {
        ...devices['iPhone 13 landscape'],
        launchOptions: { executablePath: undefined, args: [] },
      },
    },
  ],
});
