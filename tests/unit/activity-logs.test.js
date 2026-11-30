import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { reactive, nextTick } from 'vue';
import { mount, flushPromises } from '@vue/test-utils';
import apiClient from '@/api/axios.config';
import { activityLogPath } from '@/modules/settings/services/activityLogs';
import ActivityLogList from '@/modules/settings/pages/ActivityLogList.vue';
const state = reactive({ allowed: false, activeBranchId: 10, currentUser: { active_company_id: 1 } });
vi.mock('@/composables/usePermissions', () => ({ usePermissions: () => ({ canAny: () => state.allowed }) }));
vi.mock('@/stores/user', () => ({ useUserStore: () => state }));
vi.mock('@/stores/branch', () => ({ useBranchStore: () => state }));
vi.mock('@/utils/formatters', () => ({ formatDate: v => v, formatTime: () => '' }));
const wrappers = [];
const mountLogs = props => {
  const wrapper = mount(ActivityLogList, { props, global: { stubs: { AppDataTable: { props: ['items', 'totalItems'], template: '<div data-testid="rows">{{ items.map(item => item.description).join("|") }}</div>' }, AppButton: true, AppAvatar: true, 'v-icon': true, 'v-avatar': true, 'v-dialog': true } } });
  wrappers.push(wrapper); return wrapper;
};
beforeEach(() => { vi.clearAllMocks(); state.allowed = false; state.activeBranchId = 10; state.currentUser.active_company_id = 1; });
afterEach(() => wrappers.splice(0).forEach(w => w.unmount()));

describe('activity read client', () => {
  it('uses relative index and profile paths and rejects untrusted IDs', () => {
    expect(activityLogPath()).toBe('activity-logs'); expect(activityLogPath(7)).toBe('activity-logs/user/7');
    for (const id of ['https://other.invalid', '../7', '0', -1, '7?company_id=2']) expect(() => activityLogPath(id)).toThrow();
  });
  it('does not request private logs when a profile widget has no read permission', async () => {
    const w = mountLogs({ userId: 99 }); await flushPromises();
    expect(apiClient.get).not.toHaveBeenCalled(); expect(w.text()).toContain('لا تملك الصلاحية');
  });
  it('keeps the paginated response and requests the selected profile only', async () => {
    state.allowed = true; apiClient.get.mockResolvedValue({ data: { data: [{ description: 'visible' }], total: 1 } });
    const w = mountLogs({ userId: 7 }); await flushPromises();
    expect(apiClient.get).toHaveBeenCalledWith('activity-logs/user/7', expect.objectContaining({ params: { page: 1, per_page: 15, search: '' }, signal: expect.any(AbortSignal) }));
    expect(w.get('[data-testid="rows"]').text()).toContain('visible');
    await w.setProps({ userId: 8 }); await flushPromises();
    expect(apiClient.get).toHaveBeenLastCalledWith('activity-logs/user/8', expect.any(Object));
  });
  it('clears old company rows and ignores an earlier response after a context switch', async () => {
    state.allowed = true; let finishOld;
    apiClient.get.mockImplementationOnce(() => new Promise(resolve => { finishOld = resolve; }))
      .mockResolvedValueOnce({ data: { data: [{ description: 'company-two' }], total: 1 } });
    const w = mountLogs(); await nextTick();
    const firstSignal = apiClient.get.mock.calls[0][1].signal;
    state.currentUser.active_company_id = 2; await flushPromises();
    expect(firstSignal.aborted).toBe(true);
    finishOld({ data: { data: [{ description: 'old-company-one' }], total: 1 } }); await flushPromises();
    expect(w.get('[data-testid="rows"]').text()).toContain('company-two');
    expect(w.text()).not.toContain('old-company-one');
  });
  it('clears rows and prevents another request after permission is revoked', async () => {
    state.allowed = true; apiClient.get.mockResolvedValue({ data: { data: [{ description: 'private-row' }], total: 1 } });
    const w = mountLogs(); await flushPromises(); const count = apiClient.get.mock.calls.length;
    state.allowed = false; await flushPromises();
    expect(w.text()).not.toContain('private-row'); expect(apiClient.get).toHaveBeenCalledTimes(count);
  });
  it('clears the previous branch before loading the next one', async () => {
    state.allowed = true; let finish;
    apiClient.get.mockResolvedValueOnce({ data: { data: [{ description: 'old-branch' }], total: 1 } }).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const w = mountLogs(); await flushPromises(); state.activeBranchId = 11; await nextTick();
    expect(w.text()).not.toContain('old-branch'); finish({ data: { data: [{ description: 'new-branch' }], total: 1 } }); await flushPromises();
    expect(w.get('[data-testid="rows"]').text()).toContain('new-branch');
  });
  it('does not keep previous results after an API rejection', async () => {
    state.allowed = true; apiClient.get.mockResolvedValueOnce({ data: { data: [{ description: 'old-row' }], total: 1 } }).mockRejectedValueOnce({ response: { status: 403 } });
    const w = mountLogs({ userId: 7 }); await flushPromises(); await w.setProps({ userId: 8 }); await flushPromises();
    expect(w.text()).not.toContain('old-row');
  });
});
