<template>
  <div class="cart-item d-flex pa-3 border-b">
    <v-avatar size="60" rounded="lg" class="bg-grey-lighten-2 me-3">
      <v-img :src="item.image" cover></v-img>
    </v-avatar>
    
    <div class="flex-grow-1 d-flex flex-column min-w-0">
      <div class="d-flex justify-space-between align-start mb-1">
        <h4 class="text-subtitle-2 font-weight-bold text-truncate pr-2" :title="item.productName">
          {{ item.productName }}
        </h4>
        <v-btn
          icon="ri-delete-bin-line"
          size="x-small"
          color="error"
          variant="text"
          @click="cartStore.removeItem(item.variantId)"
        ></v-btn>
      </div>
      
      <div class="text-caption text-grey mb-2">{{ item.companyName }}</div>
      
      <div class="d-flex justify-space-between align-start flex-wrap gap-2 mt-auto">
        <div class="text-primary font-weight-bold pt-1">{{ item.unitPrice }} ج.م</div>
        
        <StoreQuantityControl
          :model-value="item.quantity"
          :max-stock="item.maxStock ?? 9999"
          :product-id="item.productId"
          :variant-id="item.variantId"
          source="cart"
          :compact="true"
          :allow-remove-on-decrement="true"
          @update:model-value="cartStore.updateQuantity(item.variantId, $event)"
        />
      </div>
    </div>
  </div>
</template>

<script setup>
import { useCartStore } from '@/stores/cart'
import StoreQuantityControl from '@/modules/store/components/StoreQuantityControl.vue'

const props = defineProps({
  item: {
    type: Object,
    required: true
  }
})

const cartStore = useCartStore()
</script>
