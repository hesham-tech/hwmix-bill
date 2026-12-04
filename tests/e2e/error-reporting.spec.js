import { test, expect } from '@playwright/test';
import changelogs from '../../src/config/changelogs.json' with { type: 'json' };
test.use({ serviceWorkers: 'block' });
async function fixture(page, permissions, { imageStatus = 200, listStatus = 200 } = {}) {
  const imageCalls = []; const unsafeCalls = []; const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.addInitScript(() => {
    sessionStorage.setItem('token', 'fixture-error-token'); localStorage.setItem('guidance_enabled', 'false');
    window.__revokedReportUrls = []; const revoke = URL.revokeObjectURL.bind(URL);
    URL.revokeObjectURL = url => { window.__revokedReportUrls.push(url); revoke(url); };
  });
  const jpeg = await page.evaluate(() => { const canvas = document.createElement('canvas'); canvas.width = 8; canvas.height = 8; return Array.from(atob(canvas.toDataURL('image/jpeg').split(',')[1]), char => char.charCodeAt(0)); });
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.hostname === 'do-not-fetch.example.invalid') unsafeCalls.push(url.href);
    return ['localhost', '127.0.0.1'].includes(url.hostname) && ['GET', 'HEAD'].includes(route.request().method()) ? route.continue() : route.abort();
  });
  await page.route('**/api/v1/**', async route => {
    const path = new URL(route.request().url()).pathname; let data = [];
    if (path.endsWith('/bootstrap')) data = { user: { id: 7, is_staff_or_admin: true, active_company_id: 1, company_id: 1, full_name: 'اختبار', roles: [], permissions,
      settings: { acknowledged_updates: changelogs.map(c => c.version) }, companies: [{ id: 1, name: 'شركة اختبار', settings: {} }], branches: [] } };
    else if (path.endsWith('/guidance/setup')) data = { can_manage: false, state: { hidden: true, finished: true }, steps: [], issues: [], data: {} };
    else if (path.endsWith('/error-reports/7/screenshot')) {
      imageCalls.push(route.request().headers());
      expect(route.request().headers().authorization).toBe('Bearer fixture-error-token');
      return imageStatus === 200
        ? route.fulfill({ status: 200, headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, no-store' }, body: Buffer.from(jpeg) })
        : route.fulfill({ status: imageStatus, json: { message: 'fixture private image rejected' } });
    } else if (path.endsWith('/error-reports')) {
      expect(route.request().method()).toBe('GET');
      if (listStatus !== 200) return route.fulfill({ status: listStatus, json: { message: 'fixture unavailable' } });
      return route.fulfill({ json: { data: [{ id: 7, message: 'Fixture report', type: 'error', severity: 'medium', status: 'pending', created_at: '2026-12-04T12:00:00Z',
        user: null, company: null, url: 'https://frontend.example.test', browser: 'Chrome', os: 'Test', payload: {},
        screenshot_url: 'https://do-not-fetch.example.invalid/private?token=synthetic-secret' }], total: 1, per_page: 50 } });
    }
    await route.fulfill({ json: { success: true, status: true, data } });
  });
  return { imageCalls, unsafeCalls, pageErrors };
}
for (const width of [390, 1440]) {
  test(`private report image requires an authorized blob and is revoked on close at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const observed = await fixture(page, ['admin.super']);
    await page.goto('/app/error-reports');
    await page.getByRole('button', { name: 'عرض التفاصيل', exact: true }).first().click();
    const image = page.getByRole('dialog').locator('img[src^="blob:"]').first();
    await expect(image).toBeVisible(); const url = await image.getAttribute('src');
    await expect.poll(() => image.evaluate(element => element.complete && element.naturalWidth > 0)).toBe(true);
    expect(observed.imageCalls).toHaveLength(1); expect(observed.unsafeCalls).toEqual([]);
    await page.getByRole('button', { name: 'إغلاق التفاصيل', exact: true }).first().click();
    await expect.poll(() => page.evaluate(() => window.__revokedReportUrls)).toContain(url);
    expect(observed.pageErrors).toEqual([]);
  });
  test(`company administrator never requests private report images at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const observed = await fixture(page, ['admin.company']);
    await page.goto('/app/error-reports');
    await expect(page).toHaveURL(/forbidden/);
    expect(observed.imageCalls).toEqual([]); expect(observed.unsafeCalls).toEqual([]); expect(observed.pageErrors).toEqual([]);
  });
}
test('private image rejection stays an error and never falls back to the record URL', async ({ page }) => {
  const observed = await fixture(page, ['admin.super'], { imageStatus: 403 });
  await page.goto('/app/error-reports'); await page.getByRole('button', { name: 'عرض التفاصيل', exact: true }).first().click();
  await expect(page.getByText('تعذر تحميل الصورة الخاصة.', { exact: true })).toBeVisible();
  expect(observed.unsafeCalls).toEqual([]); expect(observed.imageCalls).toHaveLength(1); expect(observed.pageErrors).toEqual([]);
});
test('report listing failure is visible instead of a successful empty list', async ({ page }) => {
  const observed = await fixture(page, ['admin.super'], { listStatus: 503 });
  await page.goto('/app/error-reports');
  await expect(page.getByText('تعذر تحميل التقارير الآن.', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: 'إعادة المحاولة', exact: true })).toBeVisible();
  expect(observed.imageCalls).toEqual([]); expect(observed.pageErrors).toEqual([]);
});
