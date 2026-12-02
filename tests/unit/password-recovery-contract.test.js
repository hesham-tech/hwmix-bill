import { beforeEach, describe, expect, it, vi } from 'vitest';
const fixture = vi.hoisted(() => ({ post: vi.fn(), loading: { loadingApi: false }, notify: vi.fn(), push: vi.fn() }));
vi.mock('@/api/axios.config', () => ({ default: { post: fixture.post } }));
vi.mock('@/stores/user', () => ({ useUserStore: () => fixture.loading }));
vi.mock('@/services/notificationManager', () => ({ default: { success: fixture.notify } }));
vi.mock('@/router', () => ({ default: { push: fixture.push } }));
import authService from '@/api/services/auth.service';

describe('password recovery API compatibility', () => {
  beforeEach(() => { vi.clearAllMocks(); fixture.loading.loadingApi = false; });
  it('accepts the generic acknowledgement without assuming account existence', async () => {
    const data = { status: true, data: [], message: 'إذا كان البريد مسجلًا، فسيصلك رمز.' };
    fixture.post.mockResolvedValue({ data });
    expect(await authService.forgotPassword({ email: 'missing@example.test' })).toEqual(data);
    expect(fixture.post).toHaveBeenCalledExactlyOnceWith('forgot-password', { email: 'missing@example.test' });
    expect(fixture.loading.loadingApi).toBe(false);
  });
  it('preserves leading zeroes in the six digit preview and checks again at reset', async () => {
    fixture.post.mockResolvedValue({ data: { status: true } });
    await authService.verifyOtp({ email: 'user@example.test', otp: '012345' });
    const payload = { email: 'user@example.test', otp: '012345', password: 'fixture-password', password_confirmation: 'fixture-password' };
    await authService.resetPassword(payload);
    expect(fixture.post.mock.calls).toEqual([['verify-otp', { email: 'user@example.test', otp: '012345' }], ['reset-password', payload]]);
    expect(fixture.push).not.toHaveBeenCalled(); // Reset does not silently create a signed-in session.
    expect(fixture.loading.loadingApi).toBe(false);
  });
  it.each([422, 429, 503])('propagates %i without automatically repeating reset or reporting success', async status => {
    const failure = { response: { status, data: { message: 'fixture failure' } } };
    fixture.post.mockRejectedValue(failure);
    await expect(authService.resetPassword({ email: 'user@example.test', otp: '123456', password: 'fixture-password' })).rejects.toBe(failure);
    expect(fixture.post).toHaveBeenCalledTimes(1);
    expect(fixture.loading.loadingApi).toBe(false);
    expect(fixture.notify).not.toHaveBeenCalled();
  });
});
