import { chromium } from '@playwright/test';
import { transformSync } from 'esbuild';
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';

// A direct launcher also works in environments where the Playwright test runner
// stalls during host discovery. Reuse exactly the assertions in the spec.
let source = readFileSync(new URL('./specs/responsive-audit.spec.ts', import.meta.url), 'utf8');
source = source.replace("import { test, expect, type Page } from '@playwright/test';", "import { expect } from '@playwright/test';");
source = source.replace(/test\.setTimeout\(\d+\);/g, '');
source = `const cases = []; const test = (name, run) => cases.push({name, run});\n${source}\nexport default cases;`;
const compiled = transformSync(source, { loader: 'ts', target: 'es2022', format: 'esm' }).code;
const compiledPath = new URL('./.responsive-audit.generated.mjs', import.meta.url);
writeFileSync(compiledPath, compiled);
const { default: cases } = await import(compiledPath.href);
const browser = await chromium.launch();
let failed = false;
try {
  for (const entry of cases) {
    if (process.argv[2] && !entry.name.includes(process.argv[2])) continue;
    console.log(`Running: ${entry.name}`);
    const context = await browser.newContext({ baseURL: 'http://127.0.0.1:5173', reducedMotion: 'reduce' });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    try {
      await entry.run({ page });
      console.log(`Passed: ${entry.name}`);
    } catch (error) {
      failed = true;
      console.error(error);
      await page.screenshot({ path: 'test-results/responsive-audit/last-failure.png', fullPage: true }).catch(() => {});
      console.error((await page.locator('body').ariaSnapshot()).slice(-14000));
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
  unlinkSync(compiledPath);
}
process.exitCode = failed ? 1 : 0;
