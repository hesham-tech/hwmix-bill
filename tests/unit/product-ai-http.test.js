vi.unmock('@/api/axios.config');
import { describe, it, expect, vi } from 'vitest';
import { AxiosError } from 'axios';
import apiClient from '@/api/axios.config';
import router from '@/router';
vi.mock('@/router', () => ({ default: { push: vi.fn(), currentRoute: { value: { name: 'invoice-create' } } } }));
vi.mock('@/services/notificationManager', () => ({ default: { error: vi.fn() } }));
vi.mock('@/stores/user', () => ({ useUserStore: () => ({ currentUser: { id: 7, active_company_id: 2 } }) }));
vi.mock('@/stores/branch', () => ({ useBranchStore: () => ({ activeBranchId: 10 }) }));

describe('optional AI request error handling', () => {
  it.each([403, 503])('does not navigate away from an invoice on optional AI status %s', async status => {
    router.push.mockClear();
    const adapter = async config => { throw new AxiosError('optional AI unavailable', 'ERR_BAD_RESPONSE', config, null, { status, data: { message: 'unavailable' }, config }); };
    await expect(apiClient.get('/ai/text-generation/status', { handleErrorsLocally: true, adapter })).rejects.toBeDefined();
    expect(router.push).not.toHaveBeenCalled();
  });
  it('preserves forbidden navigation for required GET requests', async () => {
    router.push.mockClear();
    const adapter = async config => { throw new AxiosError('forbidden', 'ERR_BAD_RESPONSE', config, null, { status: 403, data: { message: 'forbidden' }, config }); };
    await expect(apiClient.get('/products/99', { adapter })).rejects.toBeDefined();
    expect(router.push).toHaveBeenCalledWith({ path: '/app/forbidden', query: { message: 'forbidden' } });
  });
});
