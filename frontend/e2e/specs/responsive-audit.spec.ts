import { test, expect, type Page } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const evidence = 'test-results/responsive-audit';
const adminViews = ['Dashboard', 'Point of Sale', 'Product List', 'Product Settings', 'Inventory', 'Inventory Log', 'Sales', 'Customers', 'Replacement', 'Analytics', 'Promotions', 'Reports', 'Users', 'Security & Audit'];

async function isolatedSession(page: Page, role = 'Administrator', populated: boolean | 'many' | 'rich' | 'polish' = false) {
  const user = { user_id: 'audit-user', name: 'Audit User', username: 'audit', role_id: 'audit-role', role_name: role, status: 'Active', session_token: 'isolated-audit-token' };
  const category = { category_id: 'audit-category', category_name: 'Running' };
  const inventory = { inventory_id: 'audit-inventory', product_id: 'audit-product', stock_quantity: 10, reserved_quantity: 0, reorder_level: 2, srp: 2000, inventory_status: 'active' };
  const product = { product_id: 'audit-product', sku: 'MS-000001', product_name: 'Audit Running Shoe With A Long Model Name', brand: 'Nike', color: 'Black', gender: 'Unisex', size: '40', status: 'active', unit_price: 1500, category_id: category.category_id, category, inventory: [inventory] };
  const customer = { customer_id: 'audit-customer', name: 'Audit Customer With A Long Name', email: 'audit@example.test', contact_number: '09171234567', address: 'A long synthetic address for responsive table verification', gender: 'Female', age: 28, status: 'Active' };
  const sale = { sales_id: 'audit-sale', user_id: user.user_id, customer_id: customer.customer_id, transaction_date: new Date().toISOString(), total_amount: 2000, customer, user, payment: [{ payment_method: 'cash', payment_status: 'completed', amount_paid: 2000 }], sales_details: [{ sales_detail_id: 'audit-detail', product_id: product.product_id, quantity: 1, price: 2000, subtotal: 2000, product }] };
  if (populated === 'rich') {
    sale.total_amount = 125400;
    sale.payment[0].amount_paid = 125400;
    sale.sales_details[0].price = 125400;
    sale.sales_details[0].subtotal = 125400;
  }
  const fixtures: Record<string, unknown> = { product: [product], inventory: [{ ...inventory, product }], category: [category], customer: [customer], sales_transaction: [sale], user: [user] };
  if (populated === 'polish') {
    const distribution = [['Running Shoes', 46], ['Casual Shoes', 40], ['Formal Shoes', 13], ['Basketball Shoes', 1]] as const;
    fixtures.product = distribution.flatMap(([name, count], group) => Array.from({ length: count }, (_, i) => ({ ...product, product_id: group === 0 && i === 0 ? product.product_id : `product-${group}-${i}`, sku: `MS-${group}-${i}`, category: { category_id: `category-${group}`, category_name: name } })));
    sale.transaction_date = new Date(Date.now() - 15 * 86400000).toISOString();
    fixtures.returns = [{ return_id: 'audit-return', sales_id: sale.sales_id, user_id: user.user_id, return_date: new Date().toISOString(), user, sales_transaction: sale, return_details: [], total_refund: 0 }];
  }
  if (populated === 'many') fixtures.customer = Array.from({ length: 81 }, (_, i) => ({ ...customer, customer_id: `customer-${i}`, name: `Customer ${String(i + 1).padStart(3, '0')}`, email: `customer-${i}@example.test` }));
  // Never forward data requests to a live service. These tests verify UI behavior,
  // not database policies, real transactions, or third-party integrations.
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith('/api/') || !['127.0.0.1', 'localhost'].includes(url.hostname)) {
      let body: unknown = [];
      if (/rpc\/(login_user|app_whoami)$/.test(url.pathname)) body = user;
      else if (url.pathname.startsWith('/api/')) body = { ok: true, data: [] };
      else if (populated && route.request().method() === 'GET') body = fixtures[url.pathname.split('/').at(-1)!] ?? [];
      await route.fulfill({ json: body, headers: { 'content-range': '0-0/0' } });
    } else await route.continue();
  });
  await page.goto('/');
  await page.getByPlaceholder('Enter username').fill('audit');
  await page.getByPlaceholder('Enter password', { exact: true }).fill('Audit123!');
  await page.locator('button[type="submit"]').click();
  await expect(page.locator('.portal-main')).toBeVisible({ timeout: 20000 });
}

async function navigate(page: Page, view: string) {
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const menu = page.getByRole('button', { name: 'Open navigation', exact: true });
  if (await menu.isVisible()) await menu.click();
  await page.locator('nav').getByRole('button', { name: view, exact: true }).click();
  await expect(page.locator('.portal-header h2')).toHaveText(view);
  await expect(page.getByText('Loading module...', { exact: true })).toHaveCount(0);
  await expect(page.locator('[data-slot="sheet-content"]')).toHaveCount(0);
}

async function choose(page: Page, name: string, label: string) {
  await page.getByRole('combobox', { name, exact: true }).click();
  await page.getByRole('option', { name: label, exact: true }).click();
}

async function overflow(page: Page) {
  return page.evaluate(() => {
    const main = document.querySelector('.portal-main') as HTMLElement | null;
    const offenders = Array.from(document.querySelectorAll('main *')).filter(el => {
      const rect = el.getBoundingClientRect();
      const mainRect = main?.getBoundingClientRect();
      if (!mainRect || rect.width === 0 || rect.right <= mainRect.right + 2) return false;
      // Explicit scrolling regions are allowed; clipped page content is not.
      let parent = el.parentElement;
      while (parent && parent !== main) {
        if (['auto', 'scroll'].includes(getComputedStyle(parent).overflowX)) return false;
        parent = parent.parentElement;
      }
      return true;
    }).slice(0, 8).map(el => ({ tag: el.tagName, class: el.className, text: el.textContent?.slice(0, 70) }));
    return { documentOverflow: document.documentElement.scrollWidth > innerWidth + 1, mainOverflow: main ? main.scrollWidth > main.clientWidth + 2 : false, offenders };
  });
}

test('independent page-by-page responsive matrix', async ({ page }) => {
  test.setTimeout(480000);
  mkdirSync(evidence, { recursive: true });
  const errors: string[] = [];
  page.on('pageerror', err => errors.push(err.message));
  await isolatedSession(page);
  const results: unknown[] = [];
  for (const width of [320, 360, 375, 390, 414, 430, 480, 768, 820, 1024, 1280, 1440, 1920]) {
    console.log(`Checking all admin views at ${width}px`);
    await page.setViewportSize({ width, height: width === 820 ? 390 : 900 });
    await expect(page.getByRole('button', { name: 'Open navigation', exact: true })).toHaveCount(width < 1024 ? 1 : 0);
    for (const view of adminViews) {
      await navigate(page, view);
      await page.waitForTimeout(80);
      results.push({ width, view, ...await overflow(page) });
      writeFileSync(`${evidence}/matrix.json`, JSON.stringify({ results, errors }, null, 2));
      if ([320, 820, 1440].includes(width)) await page.screenshot({ path: `${evidence}/${width}-${view.replaceAll(/[^a-zA-Z]/g, '-')}.png` });
    }
  }
  writeFileSync(`${evidence}/matrix.json`, JSON.stringify({ results, errors }, null, 2));
  expect(errors).toEqual([]);
  expect(results.filter((r: any) => r.documentOverflow || r.mainOverflow)).toEqual([]);
});

test('staff navigation, drawer focus, resize, profile and logout', async ({ page }) => {
  test.setTimeout(120000);
  for (const [role, views] of [
    ['Sales Staff', ['Point of Sale', 'Sales History', 'Replacement', 'Customers']],
    ['Inventory Staff', ['Product List', 'Product Settings', 'Inventory', 'Inventory Log']],
  ] as const) {
    await page.setViewportSize({ width: 320, height: 640 });
    await isolatedSession(page, role);
    const trigger = page.getByRole('button', { name: 'Open navigation', exact: true });
    await trigger.click();
    await expect(page.locator('body')).toHaveAttribute('data-scroll-locked');
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
    for (const view of views) await navigate(page, view);
    await trigger.click();
    await page.setViewportSize({ width: 1280, height: 720 });
    await expect(page.locator('[data-slot="sheet-content"]')).toHaveCount(0);
    await expect(page.locator('body')).not.toHaveAttribute('data-scroll-locked');
    await page.locator('nav').getByRole('button', { name: 'Profile & Settings' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Sign out', exact: true }).click();
    await expect(page.getByPlaceholder('Enter username')).toBeVisible();
  }
});

test('mobile forms, analytics tabs, report types and notification interactions', async ({ page }) => {
  test.setTimeout(180000);
  await page.setViewportSize({ width: 320, height: 568 });
  await isolatedSession(page);
  mkdirSync(evidence, { recursive: true });
  const failures: unknown[] = [];
  for (const [view, trigger] of [
    ['Product List', 'Add Product'], ['Users', 'Add User'], ['Promotions', 'Create Promotion'],
  ]) {
    await navigate(page, view);
    await page.getByRole('button', { name: trigger, exact: true }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    const bounds = await dialog.boundingBox();
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.y).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(321);
    expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(569);
    await page.screenshot({ path: `${evidence}/form-${view.replaceAll(' ', '-')}.png` });
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  }
  await navigate(page, 'Point of Sale');
  await page.getByRole('button', { name: 'Search Products', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.locator('[role="dialog"] input').first().fill('audit-model');
  await expect(page.locator('[role="dialog"] [data-slot="mobile-records"]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await navigate(page, 'Analytics');
  for (const tab of ['Product Analytics', 'Department Analytics', 'Sales Analytics', 'Promotion Analytics']) {
    await choose(page, 'Analytics view', tab);
    failures.push({ view: tab, ...await overflow(page) });
  }
  await navigate(page, 'Reports');
  for (const report of ['Executive Overview', 'Sales Breakdown Report', 'Top 5 Product Rankings', 'Specific & Category Reports (All-in-One)', 'Revenue by Category Report', 'Promotion Performance Report', 'Inventory & Stock Report']) {
    await page.locator('main [role="combobox"]').nth(1).click();
    await page.getByRole('option', { name: report, exact: true }).click();
    failures.push({ view: report, ...await overflow(page) });
    await page.screenshot({ path: `${evidence}/report-${report.replaceAll(/[^a-zA-Z]/g, '-')}.png` });
  }
  for (const format of ['PDF', 'Excel']) {
    const downloading = page.waitForEvent('download');
    await page.getByRole('button', { name: `Export ${format}`, exact: true }).click();
    const download = await downloading;
    const path = `${evidence}/report.${format === 'PDF' ? 'pdf' : 'xlsx'}`;
    await download.saveAs(path);
    expect(readFileSync(path).subarray(0, format === 'PDF' ? 4 : 2).toString()).toBe(format === 'PDF' ? '%PDF' : 'PK');
  }
  await page.getByRole('button', { name: 'Open notifications', exact: true }).click();
  await page.getByRole('button', { name: 'Close notifications', exact: true }).click();
  writeFileSync(`${evidence}/subviews.json`, JSON.stringify(failures, null, 2));
  expect(failures.filter((r: any) => r.mainOverflow || r.documentOverflow)).toEqual([]);
});

test('public routes and unauthenticated guards fit small and desktop screens', async ({ page }) => {
  test.setTimeout(90000);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    return ['127.0.0.1', 'localhost'].includes(url.hostname) && !url.pathname.startsWith('/api/')
      ? route.continue() : route.fulfill({ json: [] });
  });
  for (const width of [320, 768, 1440]) {
    await page.setViewportSize({ width, height: 568 });
    for (const path of ['/', '/auth/reset-password', '/reset-password', '/auth/callback', '/admin', '/sales', '/inventory', '/missing-route']) {
      await page.goto(path);
      if (path === '/') await expect(page.getByPlaceholder('Enter username')).toBeVisible();
      await expect(page.getByRole('heading').first()).toBeVisible();
      if (['/admin', '/sales', '/inventory', '/missing-route'].includes(path)) {
        await expect(page.getByPlaceholder('Enter username')).toBeVisible();
        await expect(page).toHaveURL('http://127.0.0.1:5173/');
      } else if (path.includes('reset-password')) {
        await expect(page.getByText('Password reset link is invalid or expired. Please request a new reset link.')).toBeVisible();
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBeTruthy();
      await page.screenshot({ path: `${evidence}/public-${width}-${path.replaceAll('/', '-') || 'login'}.png` });
    }
  }
});

test('role guards and terminal lock retain focus and prevent dismissal', async ({ page }) => {
  test.setTimeout(60000);
  await page.setViewportSize({ width: 320, height: 568 });
  await isolatedSession(page, 'Sales Staff');
  for (const forbidden of ['/admin', '/inventory']) {
    await page.goto(forbidden);
    await expect(page).toHaveURL('http://127.0.0.1:5173/sales');
    await expect(page.locator('.portal-main')).toBeVisible();
    await expect(page.locator('nav').getByRole('button', { name: 'Users', exact: true })).toHaveCount(0);
  }
  await page.evaluate(() => sessionStorage.setItem('meryl_terminal_locked', 'true'));
  await page.reload();
  const lock = page.getByRole('dialog', { name: 'Terminal Locked', exact: true });
  await expect(lock).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(lock).toBeVisible();
  for (let i = 0; i < 9; i++) {
    await page.keyboard.press('Tab');
    expect(await lock.evaluate(el => el.contains(document.activeElement))).toBeTruthy();
  }
  const bounds = await lock.boundingBox();
  expect(bounds!.x).toBeGreaterThanOrEqual(0);
  expect(bounds!.y).toBeGreaterThanOrEqual(0);
  await page.screenshot({ path: `${evidence}/terminal-lock-320.png` });
  await lock.getByRole('button', { name: 'Switch Account / Sign Out', exact: true }).click();
  await expect(page.getByPlaceholder('Enter username')).toBeVisible();
});

test('populated pages, SKU cart interaction and failed customer edits', async ({ page }) => {
  test.setTimeout(180000);
  await isolatedSession(page, 'Administrator', true);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  const results: unknown[] = [];
  for (const width of [320, 390, 820, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.getByRole('button', { name: 'Open navigation', exact: true })).toHaveCount(width < 1024 ? 1 : 0);
    for (const view of adminViews) {
      await navigate(page, view);
      results.push({ width, view, ...await overflow(page) });
      writeFileSync(`${evidence}/populated.json`, JSON.stringify({ results, errors }, null, 2));
      if (width === 320) await page.screenshot({ path: `${evidence}/populated-${view.replaceAll(/[^a-zA-Z]/g, '-')}.png` });
    }
  }
  await page.setViewportSize({ width: 320, height: 640 });
  await expect(page.getByRole('button', { name: 'Open navigation', exact: true })).toBeVisible();
  await navigate(page, 'Point of Sale');
  await page.locator('#skuScanInput').fill('MS-000001');
  await page.locator('#skuScanInput').press('Enter');
  await expect(page.locator('[data-slot="mobile-records"]').getByText('Audit Running Shoe With A Long Model Name', { exact: true })).toBeVisible();
  await expect(page.locator('[data-slot="mobile-records"] input[inputmode="numeric"]').first()).toHaveValue('1');
  await page.locator('#skuScanInput').fill('MS-000001');
  await page.locator('#skuScanInput').press('Enter');
  await expect(page.locator('[data-slot="mobile-records"] input[inputmode="numeric"]').first()).toHaveValue('2');
  await page.screenshot({ path: `${evidence}/populated-mobile-cart.png` });
  await navigate(page, 'Customers');
  await page.locator('.mobile-record-actions summary').first().click();
  await page.getByRole('button', { name: 'Edit Audit Customer With A Long Name', exact: true }).click();
  await page.getByRole('dialog').locator('#name').fill('Edited Customer');
  await page.route('**/rest/v1/customer?**', route => route.request().method() === 'PATCH'
    ? route.fulfill({ status: 503, json: { message: 'Audit service unavailable' } }) : route.fallback());
  await page.getByRole('button', { name: 'Update Customer', exact: true }).click();
  await expect(page.getByText('Audit service unavailable', { exact: true })).toBeVisible();
  await expect(page.getByRole('dialog').locator('#name')).toHaveValue('Edited Customer');
  await page.keyboard.press('Escape');
  expect(errors).toEqual([]);
  expect(results.filter((r: any) => r.mainOverflow || r.documentOverflow)).toEqual([]);
});

test('mobile pagination and customer search operate on rendered records', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await isolatedSession(page, 'Administrator', 'many');
  await navigate(page, 'Customers');
  const pages = page.getByRole('navigation', { name: 'Table pages', exact: true });
  await pages.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.locator('[data-slot="mobile-records"]').getByText('Customer 011', { exact: true })).toBeVisible();
  await expect(page.locator('[data-slot="mobile-records"]').getByText('Customer 001', { exact: true })).toHaveCount(0);
  expect((await overflow(page)).mainOverflow).toBeFalsy();
  await page.getByPlaceholder('Search by name, email, or phone...').fill('Customer 081');
  await expect(page.locator('[data-slot="mobile-record"]')).toHaveCount(1);
  await expect(page.locator('[data-slot="mobile-records"]').getByText('Customer 081', { exact: true })).toBeVisible();
  await expect(pages).toHaveCount(0);
  await page.getByPlaceholder('Search by name, email, or phone...').fill('no-such-customer');
  await expect(page.locator('[data-slot="mobile-records"]')).toContainText('No customers');
});

test('mobile record details, action menus, filter sheets and chart data work', async ({ page }) => {
  test.setTimeout(120000);
  mkdirSync(evidence, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await isolatedSession(page, 'Administrator', true);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await expect(page.locator('.dashboard-metric')).toHaveCount(4);
  const gridColumns = await page.locator('.dashboard-metrics').evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length);
  expect(gridColumns).toBe(2);
  await expect(page.getByText('No previous-period data').first()).toBeVisible();
  await page.screenshot({ path: `${evidence}/redesign-dashboard-390.png` });
  await navigate(page, 'Product List');
  await expect(page.locator('main table')).toHaveCount(0);
  const record = page.locator('[data-slot="mobile-record"]').first();
  await expect(record).toContainText('10 available');
  await record.locator('.mobile-record-details summary').click();
  await expect(record.getByText('Running', { exact: true })).toBeVisible();
  await record.locator('.mobile-record-actions summary').click();
  await record.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Edit Product', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /^Filters/ }).click();
  const filters = page.getByRole('dialog', { name: 'Filter records', exact: true });
  await expect(filters).toBeVisible();
  await filters.getByRole('button', { name: 'Show results', exact: true }).click();
  await page.screenshot({ path: `${evidence}/redesign-products-390.png` });
  await navigate(page, 'Promotions');
  await expect(page.locator('input[type="date"]')).toHaveCount(0);
  await page.getByRole('button', { name: /^Filters/ }).click();
  await page.getByRole('combobox', { name: 'Promotion period', exact: true }).selectOption('custom');
  const from = page.getByRole('textbox', { name: 'Promotion start date', exact: true });
  // Native date inputs do not expose a textbox role consistently in Chromium.
  await page.locator('input[aria-label="Promotion start date"]').fill('2026-12-01');
  await page.locator('input[aria-label="Promotion end date"]').fill('2026-12-31');
  for (const input of await page.locator('input[type="date"]').all()) {
    const bounds = await input.boundingBox();
    expect(bounds!.width).toBeGreaterThan(200);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(390);
  }
  await page.screenshot({ path: `${evidence}/redesign-promotion-filters-390.png` });
  await page.getByRole('button', { name: 'Show results', exact: true }).click();
  await expect(page.locator('.mobile-filter-summary')).toContainText('2026-12-01 to 2026-12-31');
  await navigate(page, 'Analytics');
  const sizeStyles = page.getByLabel('Size availability by style');
  await sizeStyles.locator('summary').first().click();
  await expect(sizeStyles.getByText('EU 40', { exact: true })).toBeVisible();
  await page.screenshot({ path: `${evidence}/redesign-size-curve-390.png` });
  await choose(page, 'Analytics view', 'Sales Analytics');
  await choose(page, 'Revenue period', 'Daily');
  const chart = page.locator('.adaptive-chart').first();
  await expect(chart).toBeVisible();
  await chart.locator('.recharts-line-dot').last().click();
  await expect(chart.locator('.recharts-tooltip-wrapper')).toBeVisible();
  await chart.getByRole('button', { name: 'View data', exact: true }).click();
  await expect(chart.getByRole('region', { name: 'Chart values', exact: true })).toContainText('2,000');
  await page.screenshot({ path: `${evidence}/redesign-analytics-chart-390.png` });
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.locator('.analytics-desktop-tabs')).toBeVisible();
  await navigate(page, 'Product List');
  await expect(page.locator('main table')).toBeVisible();
  await expect(page.locator('[data-slot="mobile-record"]')).toHaveCount(0);
  await page.screenshot({ path: `${evidence}/redesign-products-1440.png` });
  expect(errors).toEqual([]);
});

test('dashboard compact amounts reveal exact values on touch', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await isolatedSession(page, 'Administrator', 'rich');
  const amount = page.locator('.dashboard-hero .compact-value');
  await expect(amount.locator('summary')).toContainText('125.4K');
  await amount.locator('summary').click();
  await expect(amount.locator('span')).toContainText('125,400');
  expect((await overflow(page)).mainOverflow).toBeFalsy();
});

test('mobile barcode and sales detail actions retain their dialogs', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await isolatedSession(page, 'Administrator', true);
  await navigate(page, 'Product List');
  await page.locator('.mobile-record-actions summary').first().click();
  await page.getByRole('button', { name: 'Print Barcode Label', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('dialog')).toContainText('MS-000001');
  await page.keyboard.press('Escape');
  await navigate(page, 'Sales');
  await page.locator('.mobile-record-actions summary').first().click();
  await page.getByRole('button', { name: 'View details', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('dialog')).toContainText('Audit Customer With A Long Name');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('screenshot regressions: charts, stock footer, status, replacements and ranking controls', async ({ page }) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 360, height: 800 });
  await isolatedSession(page, 'Administrator', 'polish');
  await expect(page.getByText('No revenue recorded in the last 7 days', { exact: true })).toBeVisible();
  const distribution = page.getByLabel('Inventory category distribution');
  await distribution.scrollIntoViewIfNeeded();
  await expect(distribution.getByText('Basketball Shoes', { exact: true })).toBeVisible();
  expect(await distribution.getByRole('meter').count()).toBe(4);
  await page.screenshot({ path: `${evidence}/polish-dashboard-360.png` });
  await navigate(page, 'Sales');
  const status = page.locator('[data-field="Status"]').first();
  await status.scrollIntoViewIfNeeded();
  await expect(status).toContainText('Completed');
  await expect(status.getByText('Replaced', { exact: true })).toBeVisible();
  expect(await status.getByRole('combobox').evaluate(el => el.getBoundingClientRect().width)).toBeGreaterThan(140);
  expect((await overflow(page)).mainOverflow).toBeFalsy();
  await page.screenshot({ path: `${evidence}/polish-sale-status-360.png` });
  await navigate(page, 'Product Settings');
  await page.locator('.mobile-record-actions summary').first().click();
  await page.getByRole('button', { name: 'Configure', exact: true }).first().click();
  const footer = page.locator('.stock-settings-footer');
  await footer.scrollIntoViewIfNeeded();
  for (const button of await footer.getByRole('button').all()) {
    const rect = await button.boundingBox();
    expect(rect!.x).toBeGreaterThanOrEqual(0);
    expect(rect!.x + rect!.width).toBeLessThanOrEqual(360);
    expect(rect!.height).toBeGreaterThanOrEqual(44);
  }
  await footer.screenshot({ path: `${evidence}/polish-stock-footer-360.png` });
  await footer.getByRole('button', { name: 'Cancel', exact: true }).click();
  await navigate(page, 'Replacement');
  await expect(page.locator('input[type="date"]')).toHaveCount(0);
  await page.getByRole('button', { name: /^Filters/ }).click();
  await choose(page, 'Replacement period', 'Custom range');
  await page.locator('input[aria-label="Replacement start date"]').fill('2026-12-01');
  await page.locator('input[aria-label="Replacement end date"]').fill('2026-12-31');
  for (const input of await page.locator('input[type="date"]').all()) expect((await input.boundingBox())!.width).toBeGreaterThan(200);
  await page.screenshot({ path: `${evidence}/polish-replacement-filters-360.png` });
  await page.getByRole('button', { name: 'Show results', exact: true }).click();
  await navigate(page, 'Analytics');
  await page.getByRole('combobox', { name: 'Analytics view', exact: true }).click();
  const menu = page.getByRole('listbox');
  const bounds = await menu.boundingBox();
  expect(bounds!.x).toBeGreaterThanOrEqual(0);
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(360);
  await page.screenshot({ path: `${evidence}/polish-analytics-menu-360.png` });
  await page.getByRole('option', { name: 'Sales Analytics', exact: true }).click();
  await navigate(page, 'Reports');
  await page.locator('main [role="combobox"]').nth(1).click();
  await page.getByRole('option', { name: 'Top 5 Product Rankings', exact: true }).click();
  await choose(page, 'Ranking period', 'Monthly');
  for (const label of ['Shoe Models', 'Brand', 'Size', 'Variant (Color)', 'Category', 'Department', 'Payment Method', 'All Dimensions (Grid)']) {
    await choose(page, 'Rank by', label);
    expect((await overflow(page)).mainOverflow).toBeFalsy();
  }
  await page.getByRole('combobox', { name: 'Rank by', exact: true }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${evidence}/polish-rankings-360.png` });
});
