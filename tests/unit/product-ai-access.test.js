import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { defineComponent, ref, nextTick } from 'vue';
import { useProductAiAccess } from '@/modules/products/composables/useProductAiAccess';
import apiClient from '@/api/axios.config';
vi.mock('@/api/axios.config', () => ({ default: { get: vi.fn() } }));

let wrapper, companyId, access;
const render = (id = 2) => {
  companyId = ref(id);
  wrapper = mount(defineComponent({ setup() { access = useProductAiAccess(companyId); return () => null; } }));
};
beforeEach(() => vi.clearAllMocks());
afterEach(() => wrapper?.unmount());

describe('product AI availability', () => {
  it('uses company subscription status without calling administrative accounts', async () => {
    apiClient.get.mockResolvedValue({ data: { success: true, data: { enabled: true } } });
    render(); await flushPromises();
    expect(access.canGenerateAiText.value).toBe(true);
    expect(apiClient.get).toHaveBeenCalledExactlyOnceWith('/ai/text-generation/status', expect.objectContaining({ handleErrorsLocally: true, signal: expect.any(AbortSignal) }));
  });
  it('shows the plan reason while keeping product editing independent', async () => {
    apiClient.get.mockResolvedValue({ data: { data: { enabled: false, message: 'الباقة لا تدعم توليد النصوص' } } });
    render(); await flushPromises();
    expect(access.canGenerateAiText.value).toBe(false);
    expect(access.aiAccessMessage.value).toBe('الباقة لا تدعم توليد النصوص');
  });
  it.each([403, 404, 503])('handles optional status failure %s locally', async status => {
    apiClient.get.mockRejectedValue({ response: { status } });
    render(); await flushPromises();
    expect(access.canGenerateAiText.value).toBe(false);
    expect(access.aiAccessMessage.value).toContain('يمكنك متابعة حفظ المنتج');
    expect(wrapper.exists()).toBe(true);
  });
  it('ignores stale company responses and resets availability immediately', async () => {
    let first;
    apiClient.get.mockImplementationOnce(() => new Promise(resolve => { first = resolve; }))
      .mockResolvedValueOnce({ data: { data: { enabled: false } } });
    render(); await nextTick(); const signal = apiClient.get.mock.calls[0][1].signal;
    companyId.value = 3; await flushPromises();
    expect(signal.aborted).toBe(true);
    first({ data: { data: { enabled: true } } }); await flushPromises();
    expect(access.canGenerateAiText.value).toBe(false);
  });
  it('does not make a request without an active company', async () => {
    render(null); await flushPromises(); expect(apiClient.get).not.toHaveBeenCalled();
    expect(access.canGenerateAiText.value).toBe(false);
  });
  it('aborts on unmount', () => {
    apiClient.get.mockReturnValue(new Promise(() => {})); render();
    const signal = apiClient.get.mock.calls[0][1].signal; wrapper.unmount();
    expect(signal.aborted).toBe(true);
  });
});
