import { describe, it, expect, vi, beforeEach } from 'vitest';
import { shallowMount, flushPromises } from '@vue/test-utils';
import { h } from 'vue';
import AppTextarea from '@/components/common/AppTextarea.vue';
import notificationManager from '@/services/notificationManager';
import ProductForm from '@/modules/products/components/ProductForm.vue';
import apiClient from '@/api/axios.config';
const calls = vi.hoisted(() => ({ save: vi.fn(), fetch: vi.fn() }));
vi.mock('vue-router', () => ({ useRouter: () => ({ replace: vi.fn() }) }));
vi.mock('@/stores/user', () => ({ useUserStore: () => ({ currentUser: { active_company_id: 2 }, currentCompany: { settings: {} } }) }));
vi.mock('@/services/notificationManager', () => ({ default: { error: vi.fn(), success: vi.fn() } }));
vi.mock('@/modules/products/store/product.store', async () => {
  const { ref } = await import('vue');
  return { useProductStore: () => ({ units: ref([]), defaultWarehouseId: 1, fetchUnits: async () => {}, fetchDefaultWarehouse: async () => 1, fetchProduct: calls.fetch, saveProduct: calls.save }) };
});

const stubs = {
  VTooltip: { setup(_p, { slots }) { return () => h('div', [slots.activator?.({ props: {} }), slots.default?.()]); } },
  VBtn: { props: ['disabled', 'loading'], template: '<button type="button" :disabled="disabled || loading"><slot /></button>' },
  VItem: { setup(_p, { slots }) { return () => h('div', slots.default?.({ isSelected: true, toggle: () => {} })); } },
  VForm: { template: '<form @submit.prevent="$emit(\'submit\', $event)"><slot /></form>', emits: ['submit'], setup(_p, { expose }) { expose({ validate: async () => ({ valid: true }), resetValidation: () => {} }); } },
  AppPageHeader: { template: '<header><slot name="append" /></header>' },
  AppButton: { props: ['disabled', 'loading', 'type'], template: '<button :type="type" :disabled="disabled || loading"><slot /></button>' },
};
beforeEach(() => {
  vi.clearAllMocks();
  calls.save.mockResolvedValue({ status: true, data: { id: 11 } });
  calls.fetch.mockResolvedValue({ id: 11, name: 'Existing product', desc: 'Original description', variants: [{ id: 4, stocks: [] }] });
  apiClient.get.mockImplementation(url => url === '/ai/text-generation/status'
    ? Promise.reject({ response: { status: 403 } })
    : Promise.resolve({ data: { status: true, data: [] } }));
});

describe('invoice product form with unavailable AI', () => {
  it.each([true, false])('handles AI generation success=%s without writing error text into the description', async successful => {
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});
    apiClient.get.mockImplementation(url => Promise.resolve({ data: url === '/ai/text-generation/status' ? { data: { enabled: true } } : { status: true, data: [] } }));
    apiClient.post.mockResolvedValue({ data: successful ? { success: true, data: { result: 'New AI description' } } : { success: false, message: 'Provider unavailable' } });
    const w = shallowMount(ProductForm, { props: { isDialog: true, productId: 11 }, global: { stubs } });
    await flushPromises();
    const generate = w.findAll('button').find(button => button.text().includes('توليد بالذكاء'));
    expect(generate.attributes('disabled')).toBeUndefined();
    await generate.trigger('click'); await flushPromises();
    expect(apiClient.post).toHaveBeenCalledWith('/ai/capability/text.generate', expect.objectContaining({ prompt_key: 'product.description.generate' }));
    expect(w.findComponent(AppTextarea).props('modelValue')).toBe(successful ? 'New AI description' : 'Original description');
    if (!successful) expect(notificationManager.error).toHaveBeenCalledWith('Provider unavailable');
    w.unmount(); warning.mockRestore(); errorLog.mockRestore();
  });
  it.each([null, 11])('keeps product %s saveable when optional AI status is forbidden', async productId => {
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const w = shallowMount(ProductForm, { props: { isDialog: true, productId, initialName: 'New product' }, global: { stubs } });
    await flushPromises();
    expect(apiClient.get.mock.calls.some(([url]) => url.includes('/ai/admin/'))).toBe(false);
    expect(apiClient.get).toHaveBeenCalledWith('/ai/text-generation/status', expect.objectContaining({ handleErrorsLocally: true }));
    const save = w.findAll('button').find(button => button.text() === 'حفظ');
    expect(save.attributes('disabled')).toBeUndefined();
    await w.get('form').trigger('submit'); await flushPromises();
    expect(calls.save).toHaveBeenCalledWith(expect.objectContaining({ name: productId ? 'Existing product' : 'New product' }), productId);
    expect(w.emitted('success')).toHaveLength(1);
    w.unmount(); warning.mockRestore();
  });
});
