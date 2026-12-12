import { defineConfig } from '@playwright/test';
import config from './playwright.config';

// Run against an already-started local server; avoid starting a second Vite process.
export default defineConfig({ ...config, webServer: undefined, use: { ...config.use, reducedMotion: 'reduce' } });
