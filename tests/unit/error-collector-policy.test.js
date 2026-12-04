import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ capture: vi.fn() }));
vi.mock('@/stores/user', () => ({ useUserStore: () => ({ currentUser: { id: 7, username: 'synthetic-secret', active_company_id: 1 } }) }));
vi.mock('@/stores/branch', () => ({ useBranchStore: () => ({ activeBranchId: 10 }) }));
vi.mock('@/modules/capture/utils/capture', () => ({ captureElement: mocks.capture }));
import { collectErrorInfo } from '@/modules/support/services/error-collector';
beforeEach(() => { vi.clearAllMocks(); window.history.replaceState({}, '', '/reset-password?otp=synthetic-secret'); });
describe('error collector privacy boundary', () => {
  it('collects no screenshot without explicit permission and keeps request secrets out of diagnostics', async () => {
    const data = await collectErrorInfo(new Error('token=synthetic-secret'), { request: { method: 'POST', url: 'https://api.example.test/path?token=synthetic-secret', headers: { Authorization: 'Bearer synthetic-secret' }, data: { otp: 'synthetic-secret' } } });
    expect(mocks.capture).not.toHaveBeenCalled(); expect(data.autoScreenshot).toBeNull();
    expect(JSON.stringify(data)).not.toContain('synthetic-secret'); expect(data.payload.username).toBeUndefined(); expect(data.payload.user_id).toBeUndefined();
    expect(data.payload.request).toEqual({ method: 'POST', url: 'https://api.example.test' });
  });
  it('does not leak an unparseable cyclic request through an error path', async () => {
    const request = { secret: 'synthetic-secret' }; request.self = request;
    const data = await collectErrorInfo(null, { request, extraData: { unsafe: 'synthetic-secret' } });
    expect(JSON.stringify(data)).not.toContain('synthetic-secret'); expect(mocks.capture).not.toHaveBeenCalled();
  });
});
