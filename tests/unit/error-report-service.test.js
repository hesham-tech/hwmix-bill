import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('@/api/axios.config', () => ({ resolveBaseUrl: () => 'http://localhost:5199/api/v1' }));
import service, { ErrorReportFailure } from '@/api/services/error-report.service';
import { safeReportPayload, safeReportText, safeReportUrl } from '@/modules/support/services/report-policy';
let requests;
beforeEach(() => {
  requests = []; sessionStorage.clear(); localStorage.clear();
  service.client.defaults.adapter = async config => { requests.push(config); return { data: { report_id: 7 }, status: 201, headers: {}, config }; };
});
afterEach(() => vi.restoreAllMocks());
describe('private error report transport', () => {
  it('submits only bounded diagnostic fields and prefers the active session token', async () => {
    sessionStorage.setItem('token', 'synthetic-session'); localStorage.setItem('token', 'stale-session');
    await service.submit({ message: 'Fixture Bearer synthetic-secret', url: 'https://user:pass@example.test/path?token=synthetic-secret', user_id: 99, branch_id: 99,
      payload: { timestamp: '2026-12-04', username: 'private-name', screen: { width: 390, height: 844 }, request: { method: 'post', url: 'https://api.example.test/path?token=synthetic-secret', headers: { Authorization: 'synthetic-secret' }, data: { password: 'synthetic-secret' } } } });
    expect(requests).toHaveLength(1); expect(requests[0].headers.Authorization).toBe('Bearer synthetic-session');
    const form = requests[0].data; expect(form).toBeInstanceOf(FormData); expect(form.has('user_id')).toBe(false); expect(form.has('branch_id')).toBe(false);
    expect(form.get('url')).toBe('https://example.test');
    const data = JSON.parse(form.get('payload')); expect(data.request).toEqual({ method: 'POST', url: 'https://api.example.test' });
    expect(JSON.stringify([...form.entries()])).not.toContain('synthetic-secret'); expect(data.username).toBeUndefined();
  });
  it('treats a legacy 201 with no durable identifier as failure', async () => {
    service.client.defaults.adapter = async config => ({ data: { report_id: null }, status: 201, headers: {}, config });
    await expect(service.submit({ message: 'Fixture' })).rejects.toMatchObject({ status: 503 });
  });
  it.each([413, 422, 429, 503])('sanitizes %i without retrying or logging the Axios request', async status => {
    const logger = vi.spyOn(console, 'error').mockImplementation(() => {});
    service.client.defaults.adapter = async config => { requests.push(config); throw { config: { headers: { Authorization: 'synthetic-secret' } }, response: { status, data: { error: 'synthetic-secret', request_id: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee' }, headers: { 'retry-after': '60' } } }; };
    let error; try { await service.submit({ message: 'Fixture' }); } catch (value) { error = value; }
    expect(error).toBeInstanceOf(ErrorReportFailure); expect(error.status).toBe(status); expect(error.requestId).toBe('aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee');
    expect(error.retryAfter).toBe(60); expect(error.config).toBeUndefined(); expect(error.cause).toBeUndefined();
    expect(JSON.stringify(error)).not.toContain('synthetic-secret'); expect(logger).not.toHaveBeenCalled(); expect(requests).toHaveLength(1);
  });
  it('rejects unsupported and oversized files locally before any POST', async () => {
    for (const file of [new File(['<svg/>'], 'fixture.svg', { type: 'image/svg+xml' }), new File([new Uint8Array(1048577)], 'large.jpg', { type: 'image/jpeg' })]) {
      await expect(service.submit({ message: 'Fixture', screenshot: file })).rejects.toMatchObject({ status: 422 });
    }
    expect(requests).toEqual([]);
  });
  it('does not reattach an automatic screenshot after the user explicitly removed it', async () => {
    await service.submit({ message: 'Fixture', screenshot: null, autoScreenshot: new Blob(['private-pixels'], { type: 'image/jpeg' }) });
    expect(requests[0].data.has('screenshot')).toBe(false);
  });
  it('keeps user notes explicit and rejects excessive notes rather than silently dropping them', async () => {
    await expect(service.submit({ message: 'Fixture', user_notes: 'x'.repeat(2001) })).rejects.toMatchObject({ status: 422 });
    expect(requests).toEqual([]);
  });
  it('requests a private blob by numeric identifier and never follows the supplied report URL', async () => {
    service.client.defaults.adapter = async config => { requests.push(config); return { data: new Blob(['fixture-bytes'], { type: 'image/jpeg' }), status: 200, headers: {}, config }; };
    const blob = await service.screenshot(7); expect(blob.type).toBe('image/jpeg'); expect(requests[0].url).toBe('error-reports/7/screenshot'); expect(requests[0].responseType).toBe('blob');
    await expect(service.screenshot('https://evil.example.test')).rejects.toMatchObject({ status: 422 }); expect(requests).toHaveLength(1);
  });
});
describe('client diagnostic policy', () => {
  it('strips credentials, paths and queries from URLs', () => {
    expect(safeReportUrl('https://user:pass@example.test/path?token=secret#otp')).toBe('https://example.test');
    expect(safeReportUrl('javascript:alert(1)')).toBeUndefined();
    expect(safeReportText('Bearer synthetic-secret password=synthetic-secret')).not.toContain('synthetic-secret');
  });
  it('does not clone unknown or cyclic request state', () => {
    const value = { timezone: 'UTC', extra: {} }; value.extra.cycle = value;
    expect(safeReportPayload(value)).toEqual({ timezone: 'UTC' });
  });
});
