<template>
  <div class="store-qty-wrapper">
    <div
      class="store-qty-control d-inline-flex align-center"
      :class="[
        compact ? 'store-qty-compact' : 'store-qty-regular',
        { 'store-qty-exceeded': hasExceeded, 'store-qty-disabled': disabled },
      ]"
    >
      <v-btn
        icon="ri-add-line"
        :size="compact ? 'x-small' : 'small'"
        variant="text"
        :density="compact ? 'comfortable' : 'default'"
        color="grey-darken-2"
        class="qty-step-btn"
        aria-label="زيادة الكمية"
        :disabled="disabled"
        @click="increment"
      ></v-btn>

      <input
        ref="inputRef"
        v-model="draftValue"
        type="number"
        inputmode="numeric"
        min="1"
        step="1"
        class="qty-number-input"
        aria-label="الكمية المطلوبة"
        :disabled="disabled"
        @focus="isFocused = true"
        @input="onInput"
        @blur="onBlur"
        @keydown.enter.prevent="onEnter"
      />

      <v-btn
        icon="ri-subtract-line"
        :size="compact ? 'x-small' : 'small'"
        variant="text"
        :density="compact ? 'comfortable' : 'default'"
        color="grey-darken-2"
        class="qty-step-btn"
        aria-label="إنقاص الكمية"
        :disabled="disabled || (!allowRemoveOnDecrement && modelValue <= 1)"
        @click="decrement"
      ></v-btn>
    </div>

    <!-- رسالة عدم توفر الكمية المطلوبة وزر طلب توفير المنتج (تظهر فقط عند تجاوز المخزون) -->
    <div v-if="hasExceeded" class="stock-shortage-box mt-2" :class="{ 'stock-shortage-compact': compact }" role="status" aria-live="polite">
      <div class="d-flex align-start gap-2">
        <v-icon icon="ri-error-warning-line" color="warning" :size="compact ? 16 : 18" class="flex-shrink-0 mt-1"></v-icon>
        <div class="flex-grow-1">
          <div class="shortage-title">
            الكمية المطلوبة (<strong>{{ requestedQuantity }}</strong>) غير متوفرة حالياً.
          </div>
          <div class="shortage-available">
            الكمية المتوفرة في المخزون: <strong>{{ maxStock }}</strong>
          </div>

          <div v-if="requestSent" class="shortage-sent mt-2 d-flex align-center gap-1 text-success">
            <v-icon icon="ri-checkbox-circle-fill" size="15"></v-icon>
            <span>تم تسجيل طلب التوفير لإخطار البائع.</span>
          </div>

          <div v-else class="mt-2 d-flex flex-wrap align-center gap-2">
            <v-btn
              v-if="productId"
              size="small"
              min-height="44"
              color="primary"
              variant="flat"
              rounded="pill"
              prepend-icon="ri-mail-send-line"
              :loading="sendingRequest"
              class="font-weight-bold px-3"
              @click="submitStockRequest"
            >
              طلب توفير المنتج
            </v-btn>
          </div>

          <div v-if="requestError" class="text-caption text-error mt-1">
            {{ requestError }}
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
// مكون التحكم في كمية المنتج بالمتجر عبر حقل رقمي قابل للكتابة وأزرار الزيادة والنقصان مع تنبيه المخزون وطلب التوفير
import { ref, computed, watch, onBeforeUnmount } from 'vue'
import { storeProductsApi } from '@/modules/store/api/storeProducts.api.js'

const props = defineProps({
  modelValue: {
    type: Number,
    required: true,
  },
  maxStock: {
    type: Number,
    default: 9999,
  },
  productId: {
    type: Number,
    default: null,
  },
  variantId: {
    type: Number,
    default: null,
  },
  source: {
    type: String,
    default: 'product_page',
  },
  compact: {
    type: Boolean,
    default: false,
  },
  allowRemoveOnDecrement: {
    type: Boolean,
    default: false,
  },
  disabled: {
    type: Boolean,
    default: false,
  },
})

const emit = defineEmits(['update:modelValue'])

const inputRef = ref(null)
const draftValue = ref(String(Math.max(1, Math.trunc(Number(props.modelValue) || 1))))
const exceededRequestQty = ref(null)
const sendingRequest = ref(false)
const requestSent = ref(false)
const requestError = ref(null)
const isFocused = ref(false)

const effectiveMax = computed(() => Math.max(0, Math.trunc(Number(props.maxStock ?? 9999))))
const requestedQuantity = computed(() => exceededRequestQty.value ?? Math.max(1, Math.trunc(Number(props.modelValue) || 1)))
const hasExceeded = computed(() => (exceededRequestQty.value !== null || effectiveMax.value === 0) && requestedQuantity.value > effectiveMax.value)
let requestGeneration = 0
const resetRequest = () => { requestGeneration++; sendingRequest.value = false; requestSent.value = false; requestError.value = null }
onBeforeUnmount(() => { requestGeneration++ })

watch(() => [props.productId, props.variantId, props.maxStock], () => {
  resetRequest()
  isFocused.value = false
  exceededRequestQty.value = null
  requestSent.value = false
  requestError.value = null
  draftValue.value = String(Math.max(1, Math.trunc(Number(props.modelValue) || 1)))
})

watch(() => props.modelValue, (newVal) => {
  if (!isFocused.value && !hasExceeded.value) {
    draftValue.value = String(Math.max(1, Math.trunc(Number(newVal) || 1)))
  }
})

const clearExceededState = () => {
  resetRequest()
  exceededRequestQty.value = null
  requestSent.value = false
  requestError.value = null
}

const triggerExceeded = (requested) => {
  resetRequest()
  exceededRequestQty.value = requested
  requestSent.value = false
  requestError.value = null
  if (effectiveMax.value >= 1 && props.modelValue !== effectiveMax.value) {
    emit('update:modelValue', effectiveMax.value)
  }
}

const increment = () => {
  if (props.disabled) return
  const current = Math.max(1, Math.trunc(Number(props.modelValue) || 1))
  const next = current + 1
  if (next > effectiveMax.value) {
    triggerExceeded(next)
    draftValue.value = String(Math.max(1, effectiveMax.value))
    return
  }
  clearExceededState()
  draftValue.value = String(next)
  emit('update:modelValue', next)
}

const decrement = () => {
  if (props.disabled) return
  const current = Math.max(1, Math.trunc(Number(props.modelValue) || 1))
  if (current <= 1) {
    if (props.allowRemoveOnDecrement) {
      clearExceededState()
      emit('update:modelValue', 0)
    }
    return
  }
  const next = current - 1
  clearExceededState()
  draftValue.value = String(next)
  emit('update:modelValue', next)
}

const onInput = (event) => {
  isFocused.value = true
  const raw = String(event.target.value ?? '').trim()
  if (raw === '') {
    clearExceededState()
    return
  }

  const parsed = Math.trunc(Number(raw))
  if (!Number.isFinite(parsed) || parsed < 1) {
    clearExceededState()
    return
  }

  if (parsed > effectiveMax.value) {
    triggerExceeded(parsed)
    return
  }

  clearExceededState()
  emit('update:modelValue', parsed)
}

const onBlur = () => {
  isFocused.value = false
  const raw = String(draftValue.value ?? '').trim()
  const parsed = Math.trunc(Number(raw))

  if (raw === '' || !Number.isFinite(parsed) || parsed < 1) {
    const fallback = Math.max(1, Math.trunc(Number(props.modelValue) || 1))
    draftValue.value = String(fallback)
    return
  }

  if (parsed > effectiveMax.value) {
    // نثبت الرقم الفعلي في الحقل على الحد المتاح مع الإبقاء على رسالة الكمية المطلوبة المتجاوزة
    const capped = Math.max(1, effectiveMax.value)
    draftValue.value = String(capped)
    if (effectiveMax.value >= 1) {
      emit('update:modelValue', capped)
    }
    return
  }

  draftValue.value = String(parsed)
  emit('update:modelValue', parsed)
}

const onEnter = () => {
  inputRef.value?.blur()
}

const submitStockRequest = async () => {
  if (props.disabled || !props.productId || !hasExceeded.value || sendingRequest.value) return
  const generation = ++requestGeneration
  sendingRequest.value = true
  requestError.value = null
  try {
    await storeProductsApi.requestStock(props.productId, {
      variant_id: props.variantId || undefined,
      requested_quantity: requestedQuantity.value,
      source: props.source,
    })
    if (generation === requestGeneration) requestSent.value = true
  } catch (err) {
    if (generation === requestGeneration) requestError.value = err?.response?.data?.message || 'تعذر إرسال طلب التوفير حالياً، يرجى المحاولة مرة أخرى.'
  } finally {
    if (generation === requestGeneration) sendingRequest.value = false
  }
}
</script>

<style scoped>
.store-qty-wrapper {
  min-width: 0;
  max-width: 100%;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
}

.store-qty-control {
  background: #f8fafc;
  border: 1px solid #cbd5e1;
  border-radius: 10px;
  overflow: hidden;
  transition: border-color 0.2s ease, box-shadow 0.2s ease;
}

.store-qty-control:focus-within {
  border-color: #1a73e8;
  box-shadow: 0 0 0 2px rgba(26, 115, 232, 0.14);
}

.store-qty-control.store-qty-exceeded {
  border-color: #f59e0b;
  box-shadow: 0 0 0 2px rgba(245, 158, 11, 0.14);
}

.store-qty-control.store-qty-disabled {
  opacity: 0.6;
}

.store-qty-regular .qty-number-input {
  width: 58px;
  height: 44px;
  font-size: 16px;
}

.store-qty-compact {
  border-radius: 8px;
}

.store-qty-compact .qty-number-input {
  width: 44px;
  height: 44px;
  font-size: 16px;
}

.qty-number-input {
  border: none;
  background: transparent;
  text-align: center;
  font-weight: 700;
  color: #0f172a;
  outline: none;
  padding: 0 4px;
  -moz-appearance: textfield;
}

.qty-number-input::-webkit-outer-spin-button,
.qty-number-input::-webkit-inner-spin-button {
  -webkit-appearance: none;
  margin: 0;
}

.qty-step-btn {
  min-width: 44px !important;
  min-height: 44px;
  border-radius: 0 !important;
}

.stock-shortage-box {
  background: #fffbeb;
  border: 1px solid #fde68a;
  border-radius: 12px;
  padding: 10px 12px;
  color: #78350f;
  font-size: 13px;
  line-height: 1.5;
  max-width: 340px;
  width: 100%;
  overflow-wrap: anywhere;
}

.stock-shortage-compact {
  padding: 8px 10px;
  font-size: 12px;
  border-radius: 10px;
  max-width: 100%;
}

.shortage-available {
  color: #92400e;
  font-size: 12px;
}

.shortage-sent {
  font-size: 12px;
  font-weight: 600;
}
</style>
