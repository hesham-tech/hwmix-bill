import { test, expect } from '@playwright/test';
import changelogs from '../../src/config/changelogs.json' with { type: 'json' };

test.use({ serviceWorkers: 'block' });

async function fixture(page, { terminal = 'completed', postStatus = 202, failPoll = false } = {}) {
  const observed = { posts: 0, polls: 0, reports: 0, errors: [], unsafe: [] };
  page.on('pageerror', error => observed.errors.push(error.message));
  await page.addInitScript(() => {
    sessionStorage.setItem('token', 'fixture-import-token');
    localStorage.setItem('guidance_enabled', 'false');
  });
  await page.route('**/*', route => {
    const request = route.request(); const url = new URL(request.url());
    if (['localhost', '127.0.0.1'].includes(url.hostname) && ['GET', 'HEAD'].includes(request.method())) return route.continue();
    observed.unsafe.push(url.origin + url.pathname);
    return route.abort();
  });
  await page.route('**/api/v1/**', async route => {
    const request = route.request(); const path = new URL(request.url()).pathname; let data = [];
    if (path.endsWith('/bootstrap')) data = { user: {
      id: 7, is_staff_or_admin: true, active_company_id: 1, company_id: 1, full_name: 'اختبار الاستيراد',
      permissions: ['products.view_all', 'products.import', 'products.export'], roles: [], subscription: { status: 'active' },
      settings: { acknowledged_updates: changelogs.map(c => c.version) },
      companies: [{ id: 1, name: 'شركة اختبار', settings: {} }], branches: [],
    } };
    else if (path.endsWith('/guidance/setup')) data = { can_manage: false, state: { hidden: true, finished: true }, steps: [], issues: [], data: {} };
    else if (path.endsWith('/export-import/import')) {
      observed.posts++;
      expect(request.method()).toBe('POST');
      expect(request.headers().authorization).toBe('Bearer fixture-import-token');
      expect(request.postData()).toContain('name="model_type"');
      expect(request.postData()).toContain('products');
      expect(request.postData()).not.toContain('name="company_id"');
      return route.fulfill({ status: postStatus, json: postStatus === 202 ? { success: true, data: { id: 42, status: 'pending' } } : { message: 'invalid fixture input' } });
    } else if (path.endsWith('/export-import/42/errors')) {
      observed.reports++;
      expect(request.headers().authorization).toBe('Bearer fixture-import-token');
      return route.fulfill({ status: 200, contentType: 'text/csv', body: 'record,reason\n2,invalid row' });
    } else if (path.endsWith('/export-import/42')) {
      observed.polls++;
      if (failPoll && observed.polls === 1) return route.fulfill({ status: 503, json: { message: 'fixture unavailable' } });
      data = { id: 42, status: terminal, progress: 100, type: 'import', errors: {
        success_count: terminal === 'completed' ? 3 : 0, failed_count: terminal === 'completed' ? 40 : 0, details_truncated: terminal === 'completed',
        error_code: terminal === 'failed' ? 'file_changed' : null,
        failed_details: [{ row: 2, reason: 'اسم المنتج أو تنسيق السجل غير صالح.', data: ['DO-NOT-RENDER-CSV'] }],
      } };
    } else if (path.endsWith('/products')) data = { data: [], meta: { total: 0, current_page: 1, last_page: 1, per_page: 15 } };
    await route.fulfill({ json: { success: true, data } });
  });
  return observed;
}

async function upload(page) {
  await page.goto('/app/products');
  await page.getByTestId('import-products').click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('input[type=file]').setInputFiles({ name: 'products.csv', mimeType: 'text/csv', buffer: Buffer.from('ID,name,description,active\n1,fixture,,yes') });
  await dialog.getByRole('button', { name: 'بدء الاستيراد', exact: true }).click();
  return dialog;
}

for (const width of [390, 1440]) {
  test(`private import shows bounded partial results and authenticated errors at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    const observed = await fixture(page);
    const dialog = await upload(page);
    await expect(dialog.getByRole('heading', { name: 'اكتملت عملية الاستيراد', exact: true })).toBeVisible();
    await expect(dialog.getByText('تُعرض أول 20 نتيجة فاشلة فقط.')).toBeVisible();
    await expect(dialog.getByText('DO-NOT-RENDER-CSV')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath('dependency-rtl.png'), fullPage: true });
    const downloaded = page.waitForEvent('download');
    await dialog.getByRole('button', { name: 'تنزيل تقرير الأخطاء', exact: true }).click();
    expect((await downloaded).suggestedFilename()).toBe('import_errors_42.csv');
    expect(observed.posts).toBe(1); expect(observed.reports).toBe(1);
    expect(observed.errors).toEqual([]);
    expect(observed.unsafe.filter(url => !/fonts\.google/.test(url))).toEqual([]);
  });

  test(`failed import does not claim success at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const observed = await fixture(page, { terminal: 'failed' });
    const dialog = await upload(page);
    await expect(dialog.getByRole('heading', { name: 'لم تكتمل عملية الاستيراد', exact: true })).toBeVisible();
    await expect(dialog.getByText('تغير ملف الاستيراد. راجع المهمة قبل إعادة المحاولة.')).toBeVisible();
    expect(observed.posts).toBe(1); expect(observed.errors).toEqual([]);
  });
}

test('failed status GET can be retried without resubmitting the file', async ({ page }) => {
  const observed = await fixture(page, { failPoll: true });
  const dialog = await upload(page);
  await expect(dialog.getByRole('alert')).toContainText('تعذر جلب حالة المهمة');
  await dialog.getByRole('button', { name: 'إعادة فحص حالة المهمة', exact: true }).click();
  await expect(dialog.getByRole('heading', { name: 'اكتملت عملية الاستيراد', exact: true })).toBeVisible();
  expect(observed.posts).toBe(1); expect(observed.polls).toBe(2);
});

test('failed POST remains explicit and never resubmits automatically', async ({ page }) => {
  const observed = await fixture(page, { postStatus: 422 });
  const dialog = await upload(page);
  await expect(dialog.getByRole('alert')).toContainText('راجع سجل المهام');
  await expect(dialog.getByRole('button', { name: 'بدء الاستيراد', exact: true })).toBeVisible();
  expect(observed.posts).toBe(1); expect(observed.polls).toBe(0);
});
