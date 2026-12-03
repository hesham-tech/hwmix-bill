import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import StoreQuantityControl from '@/modules/store/components/StoreQuantityControl.vue'
import { storeProductsApi } from '@/modules/store/api/storeProducts.api.js'

vi.mock('@/modules/store/api/storeProducts.api.js', () => ({
  storeProductsApi: {
    requestStock: vi.fn(),
  },
}))


const stubs = {
  VIcon: { template: '<i />' },
  VBtn: {
    props: ['disabled', 'loading'],
    emits: ['click'],
    template: '<button type="button" :disabled="disabled" @click="$emit(\'click\', $event)"><slot /></button>',
  },
}

describe('StoreQuantityControl', () => {
  beforeEach(() => {
    storeProductsApi.requestStock.mockReset().mockResolvedValue({ data: { success: true } })
  })

  it('renders an editable number input without showing stock count when within limit', async () => {
    const wrapper = mount(StoreQuantityControl, {
      props: {
        modelValue: 1,
        maxStock: 3,
        productId: 401,
        variantId: 11,
        source: 'product_page',
      },
      global: { stubs },
    })

    const input = wrapper.get('input[type="number"]')
    expect(input.element.value).toBe('1')
    expect(wrapper.text()).not.toContain('المتوفر')
    expect(wrapper.text()).not.toContain('طلب توفير المنتج')

    await input.setValue('2')
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([2])
    expect(wrapper.text()).not.toContain('المتوفر')
    wrapper.unmount()
  })

  it('reveals available stock and restock request button only when exceeding stock and submits request', async () => {
    const wrapper = mount(StoreQuantityControl, {
      props: {
        modelValue: 1,
        maxStock: 3,
        productId: 401,
        variantId: 11,
        source: 'cart',
      },
      global: { stubs },
    })

    const input = wrapper.get('input[type="number"]')
    await input.setValue('15')

    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([3])
    expect(wrapper.text()).toContain('15')
    expect(wrapper.text()).toContain('3')
    expect(wrapper.text()).toContain('طلب توفير المنتج')

    // حتى بعد فقدان التركيز يظل تنبيه الطلب متاحاً مع تثبيت القيمة على المتاح فعلياً
    await input.trigger('blur')
    expect(input.element.value).toBe('3')
    expect(wrapper.text()).toContain('طلب توفير المنتج')

    const requestBtn = wrapper.findAll('button').find(b => b.text().includes('طلب توفير المنتج'))
    expect(requestBtn).toBeDefined()
    await requestBtn.trigger('click')

    expect(storeProductsApi.requestStock).toHaveBeenCalledWith(401, {
      variant_id: 11,
      requested_quantity: 15,
      source: 'cart',
    })
    await wrapper.vm.$nextTick()
    expect(wrapper.text()).toContain('تم تسجيل طلب التوفير لإخطار البائع.')
    wrapper.unmount()
  })

  it('shows shortage message when clicking increment at maxStock and hides it on decrement', async () => {
    const wrapper = mount(StoreQuantityControl, {
      props: {
        modelValue: 3,
        maxStock: 3,
        productId: 401,
        variantId: 11,
      },
      global: { stubs },
    })

    await wrapper.get('button[aria-label="زيادة الكمية"]').trigger('click')
    expect(wrapper.text()).toContain('4')
    expect(wrapper.text()).toContain('3')
    expect(wrapper.text()).toContain('طلب توفير المنتج')

    await wrapper.get('button[aria-label="إنقاص الكمية"]').trigger('click')
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([2])
    expect(wrapper.text()).not.toContain('طلب توفير المنتج')
    wrapper.unmount()
  })
  it('allows requesting one when stock is zero while keeping quantity editable',async()=>{
    const w=mount(StoreQuantityControl,{props:{modelValue:1,maxStock:0,productId:401,variantId:11},global:{stubs}});
    expect(w.get('input').attributes('disabled')).toBeUndefined();expect(w.text()).toContain('طلب توفير المنتج');
    await w.findAll('button').find(b=>b.text().includes('طلب توفير المنتج')).trigger('click');await flushPromises();
    expect(storeProductsApi.requestStock).toHaveBeenCalledWith(401,expect.objectContaining({requested_quantity:1,variant_id:11}));w.unmount()
  })
  it('ignores late success after changing variant and allows a new request',async()=>{
    let finish;storeProductsApi.requestStock.mockReturnValueOnce(new Promise(r=>finish=r));
    const w=mount(StoreQuantityControl,{props:{modelValue:1,maxStock:3,productId:401,variantId:11},global:{stubs}});
    await w.get('input').setValue('15');await w.findAll('button').find(b=>b.text().includes('طلب توفير المنتج')).trigger('click');
    await w.setProps({variantId:12});await w.get('input').setValue('20');finish({});await flushPromises();
    expect(w.text()).not.toContain('تم تسجيل');await w.findAll('button').find(b=>b.text().includes('طلب توفير المنتج')).trigger('click');await flushPromises();
    expect(storeProductsApi.requestStock).toHaveBeenLastCalledWith(401,expect.objectContaining({variant_id:12,requested_quantity:20}));expect(w.text()).toContain('تم تسجيل');w.unmount()
  })
  it('ignores late failure after editing the requested quantity',async()=>{
    let fail;storeProductsApi.requestStock.mockReturnValueOnce(new Promise((r,j)=>fail=j));
    const w=mount(StoreQuantityControl,{props:{modelValue:1,maxStock:3,productId:401,variantId:11},global:{stubs}});
    await w.get('input').setValue('15');await w.findAll('button').find(b=>b.text().includes('طلب توفير المنتج')).trigger('click');await w.get('input').setValue('25');fail(new Error('old request failed'));await flushPromises();expect(w.text()).not.toContain('تعذر');expect(w.text()).toContain('25');w.unmount()
  })
  it('resets success on product changes and shows server errors for the current request',async()=>{
    const w=mount(StoreQuantityControl,{props:{modelValue:1,maxStock:0,productId:401,variantId:11},global:{stubs}});
    await w.findAll('button').find(b=>b.text().includes('طلب توفير المنتج')).trigger('click');await flushPromises();expect(w.text()).toContain('تم تسجيل');
    await w.setProps({productId:402});expect(w.text()).not.toContain('تم تسجيل');storeProductsApi.requestStock.mockRejectedValueOnce({response:{data:{message:'راجع الكمية المطلوبة'}}});await w.findAll('button').find(b=>b.text().includes('طلب توفير المنتج')).trigger('click');await flushPromises();expect(w.text()).toContain('راجع الكمية');w.unmount()
  })
  it('restores invalid input and keeps explicit cart removal working',async()=>{
    const w=mount(StoreQuantityControl,{props:{modelValue:1,maxStock:3,productId:401,allowRemoveOnDecrement:true},global:{stubs}});
    await w.get('input').setValue('');await w.get('input').trigger('blur');expect(w.get('input').element.value).toBe('1');await w.get('button[aria-label="إنقاص الكمية"]').trigger('click');expect(w.emitted('update:modelValue').at(-1)).toEqual([0]);w.unmount()
  })

})
