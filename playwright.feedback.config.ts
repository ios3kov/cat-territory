import { defineConfig, devices } from '@playwright/test';
import base from './playwright.config';

export default defineConfig({
  ...base,
  // Give each animation test the full renderer budget on CI.
  workers: process.env.CI ? 1 : base.workers,
  testMatch:
    /(?:audit-fixes|puzzle-identity|cache-metadata|session-metrics|audio-recovery|cat-motion|ux|starter-free|auto-x-backfill|haptics|board-strokes|touch-timing|slide-next-level|slide-followthrough|achievement-feedback)\.spec\.ts/,
  projects: [
    {
      name: 'webkit-portrait',
      use: {
        ...devices['iPhone 13'],
        launchOptions: { executablePath: undefined, args: [] },
      },
    },
  ],
});
