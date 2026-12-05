import { beforeEach, describe, expect, it, vi } from 'vitest';
import { assertApiRequestOrigin } from '@/api/requestOrigin';
vi.unmock('@/api/axios.config');

vi.mock('@/router', () => ({ default: { currentRoute: { value: {} }, push: vi.fn() } }));
vi.mock('@/services/notificationManager', () => ({ default: { error: vi.fn(), warning: vi.fn() } }));
vi.mock('@/stores/user', () => ({ useUserStore: () => ({ currentUser: { active_company_id: 7 } }) }));
vi.mock('@/stores/branch', () => ({ useBranchStore: () => ({ activeBranchId: 10 }) }));

import client from '@/api/axios.config';

describe('authenticated API origin boundary', () => {
  beforeEach(() => { sessionStorage.clear(); localStorage.clear(); sessionStorage.setItem('token', 'fixture-token'); });

  it.each(['https://foreign.invalid/file', '//foreign.invalid/file', '\\\\foreign.invalid/file', 'data:text/plain,private', 'https://user:pass@api.example.test/file'])('rejects untrusted targets: %s', url => {
    expect(() => assertApiRequestOrigin({ url }, 'https://api.example.test/api/v1', 'https://front.example.test')).toThrow();
  });

  it('rejects a per-request base URL override', () => {
    expect(() => assertApiRequestOrigin({ url: 'products', baseURL: 'https://foreign.invalid/api' }, 'https://api.example.test/api/v1', 'https://front.example.test')).toThrow();
  });

  it('preserves relative and absolute paths on the configured API origin', () => {
    for (const url of ['products', '/api/v1/products', 'https://api.example.test/api/v1/products']) {
      expect(() => assertApiRequestOrigin({ url }, 'https://api.example.test/api/v1', 'https://front.example.test')).not.toThrow();
    }
  });

  it.each(['https://foreign.invalid/collect', 'v1/https://foreign.invalid/collect', 'v1///foreign.invalid/collect', '/v1///foreign.invalid/collect'])('stops the real client before its adapter receives a foreign request: %s', async url => {
    const adapter = vi.fn();
    await expect(client.get(url, { adapter, handleErrorsLocally: true })).rejects.toMatchObject({ code: 'ERR_UNTRUSTED_API_ORIGIN' });
    expect(adapter).not.toHaveBeenCalled();
  });

  it.each(['export-import/import', 'v1/export-import/import', '/v1/export-import/import'])('preserves FormData and headers after normalizing a legitimate path: %s', async url => {
    const data = new FormData(); data.append('file', new Blob(['fixture']), 'fixture.csv');
    let sent;
    await client.post(url, data, { adapter: async config => {
      sent = config; return { data: {}, status: 202, headers: {}, config };
    } });
    expect(sent.url).toBe('export-import/import');
    expect(sent.data).toBe(data);
    expect(sent.headers.get('Authorization')).toBe('Bearer fixture-token');
    expect(sent.headers.get('X-Company-Id')).toBe('7');
    expect(sent.headers.get('X-Branch-Id')).toBe('10');
    expect(sent.withCredentials).toBe(false);
  });
});
