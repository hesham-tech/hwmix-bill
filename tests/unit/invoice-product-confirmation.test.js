import { describe, it, expect, vi } from 'vitest';
import { shallowMount } from '@vue/test-utils';
import InvoiceItemsList from '@/modules/invoices/components/InvoiceItemsList.vue';

vi.mock('vuetify', async () => {
  const { ref } = await import('vue');
  return { useDisplay: () => ({ xs: ref(false) }) };
});
const stubs = {
  ProductSelector: { template: '<div />', methods: { focus() {}, reset() {} } },
  VIcon: true, VToolbarTitle: true, VToolbar: true, VSelect: true,
  VCardText: true, VCardActions: true, VCard: true, VDialog: true,
  VChip: true, EmptyState: true, AppAvatar: true,
  VBtn: { template: '<button type="button"><slot /></button>' },
  AppInput: { props: ['modelValue', 'disabled'], emits: ['update:modelValue'], template: '<input :value="modelValue" :disabled="disabled" @input="$emit(\'update:modelValue\', Number($event.target.value))" />' },
};

describe('new invoice product confirmation', () => {
  it('opens product creation beside search without adding an invoice item', async () => {
    const w = shallowMount(InvoiceItemsList, { props: { items: [] }, global: { stubs } });
    await w.get('[aria-label="إنشاء منتج جديد"]').trigger('click');
    expect(w.emitted('create-product')).toEqual([['']]);
    expect(w.emitted('add')).toBeUndefined();
    w.unmount();
  });
  it('keeps a new product pending until Enter confirms the edited quantity and price', async () => {
    const w = shallowMount(InvoiceItemsList, { props: { items: [] }, global: { stubs } });
    await w.vm.selectProductForConfirmation({ product_id: 12, variant_id: 8, name: 'New product', unit_price: 20 });
    expect(w.emitted('add')).toBeUndefined();
    const quantity = w.get('.col-qty input');
    const price = w.get('.col-price input');
    await quantity.setValue(3);
    await price.setValue(25);
    await quantity.trigger('keydown', { key: 'Enter' });
    expect(w.emitted('add')).toHaveLength(1);
    expect(w.emitted('add')[0][0]).toMatchObject({ product_id: 12, variant_id: 8, quantity: 3, unit_price: 25, total: 75 });
    w.unmount();
  });
});
