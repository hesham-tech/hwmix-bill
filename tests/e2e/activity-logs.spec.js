import { test, expect } from '@playwright/test';
import changelogs from '../../src/config/changelogs.json' with { type: 'json' };
test.use({ serviceWorkers: 'block' });
test.setTimeout(60_000);
async function fixture(page, allowed = true, denied = false) {
  const calls = []; const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => { sessionStorage.setItem('token', 'fixture-activity-session'); localStorage.setItem('guidance_enabled', 'false'); });
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    return ['localhost', '127.0.0.1'].includes(url.hostname) && ['GET', 'HEAD'].includes(route.request().method()) ? route.continue() : route.abort();
  });
  await page.route('**/api/v1/**', async route => {
    const req = route.request(); const path = new URL(req.url()).pathname; let data = [];
    if (path.endsWith('/bootstrap')) data = { user: { id: 7, is_staff_or_admin: true, active_company_id: 1, company_id: 1, full_name: 'مستخدم اختبار', roles: [],
      permissions: allowed ? ['activity_logs.view_self'] : ['users.view_self'], subscription: { status: 'active' },
      settings: { acknowledged_updates: changelogs.map(c => c.version) }, companies: [{ id: 1, name: 'شركة اختبار', settings: {} }], branches: [] } };
    else if (path.includes('/guidance/')) data = { can_manage: false, state: { hidden: true, finished: true }, steps: [], issues: [], data: {} };
    else if (path.includes('/activity-logs')) {
      calls.push({ path, headers: req.headers() });
      expect(req.headers().authorization).toBe('Bearer fixture-activity-session');
      expect(new URL(req.url()).searchParams.has('company_id')).toBe(false);
      if (denied) return route.fulfill({ status: 403, json: { status: false, message: 'ليس لديك صلاحية لقراءة سجلات النشاط.' } });
      data = [{ id: 1, model: 'App\\Models\\Invoice', row_id: 77, action: 'updated', description: 'ALLOWED_ACTIVITY',
        old_values: { name: 'before', password: '[REDACTED]' }, new_values: { name: 'after', password: '[REDACTED]' },
        user: { id: 7, nickname: 'مستخدم اختبار', name: 'مستخدم اختبار', avatar_url: null }, company: { id: 1, name: 'شركة اختبار' },
        ip_address: '127.0.0.1', user_agent: 'Chrome', created_at: '2026-11-15 12:00:00' }];
      return route.fulfill({ json: { status: true, data, total: 1, meta: { current_page: 1, per_page: 15, total: 1 } } });
    }
    return route.fulfill({ json: { status: true, data } });
  });
  await page.goto('/app/activity-logs', { waitUntil: 'domcontentloaded', timeout: 30_000 });
  return { calls, errors };
}
for (const width of [390, 1440]) {
  test(`authorized activity rows and sanitized details work at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const { calls, errors } = await fixture(page);
    await expect(page.getByText('ALLOWED_ACTIVITY').first()).toBeVisible();
    await page.getByText('ALLOWED_ACTIVITY').first().click();
    await expect(page.getByText('تفاصيل التغييرات')).toBeVisible();
    await expect(page.getByText('before', { exact: true })).toBeVisible();
    await expect(page.getByText('after', { exact: true })).toBeVisible();
    expect(calls.length).toBeGreaterThan(0); expect(errors).toEqual([]);
  });
  test(`actor without activity permission never requests logs at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const { calls, errors } = await fixture(page, false);
    await expect(page).toHaveURL(/forbidden/); expect(calls).toEqual([]); expect(errors).toEqual([]);
  });
  test(`API 403 exposes no activity row at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const { calls, errors } = await fixture(page, true, true);
    await expect.poll(() => calls.length).toBeGreaterThan(0);
    await expect(page.getByText('ALLOWED_ACTIVITY')).toHaveCount(0); expect(errors).toEqual([]);
  });
}
