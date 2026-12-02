vi.unmock('@/api/axios.config');
import { describe, it, expect, vi } from 'vitest';
import { AxiosError } from 'axios';
import apiClient from '@/api/axios.config';
vi.mock('@/router', () => ({ default: { push: vi.fn(), currentRoute: { value: { name: 'fixture' } } } }));
vi.mock('@/services/notificationManager', () => ({ default: { error: vi.fn() } }));
vi.mock('@/stores/user', () => ({ useUserStore: () => ({ currentUser: { id: 7, active_company_id: 1 } }) }));
vi.mock('@/stores/branch', () => ({ useBranchStore: () => ({ activeBranchId: 10 }) }));

const success = config => Promise.resolve({ data: { status: true }, status: 200, statusText: 'OK', headers: {}, config });
describe('idempotency headers through the real Axios request interceptor', () => {
  it('preserves the same generated key when retrying a failed request config', async () => {
    const keys = [];
    const adapter = async config => {
      keys.push(config.headers.get('X-Idempotency-Key'));
      if (keys.length === 1) throw new AxiosError('fixture-disconnect', 'ERR_NETWORK', config);
      return success(config);
    };
    let failed;
    try { await apiClient.post('/fixture', { amount: 1 }, { adapter, handleErrorsLocally: true }); } catch (error) { failed = error; }
    expect(failed).toBeDefined();
    await apiClient.request(failed.config);
    expect(keys).toHaveLength(2);
    expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/i);
    expect(keys[1]).toBe(keys[0]);
  });
  it.each(['Idempotency-Key', 'idempotency-key'])('accepts %s without adding a contradictory second key', async header => {
    await apiClient.post('/fixture', {}, { headers: { [header]: 'agent-attempt' }, adapter: async config => {
      expect(config.headers.get('Idempotency-Key')).toBe('agent-attempt');
      expect(config.headers.has('X-Idempotency-Key')).toBe(false);
      return success(config);
    } });
  });
  it('omits both keys for confirmed database restore while preserving its confirmation header', async () => {
    await apiClient.post('/backups/7/restore', { token: 'fixture-secondary' }, {
      skipIdempotency: true, headers: { 'X-Idempotency-Key': 'old', 'Idempotency-Key': 'legacy', 'X-Backup-Confirmation-Token': 'fixture-confirmation' },
      adapter: async config => {
        expect(config.headers.has('X-Idempotency-Key')).toBe(false);
        expect(config.headers.has('Idempotency-Key')).toBe(false);
        expect(config.headers.get('X-Backup-Confirmation-Token')).toBe('fixture-confirmation');
        return success(config);
      },
    });
  });
});
