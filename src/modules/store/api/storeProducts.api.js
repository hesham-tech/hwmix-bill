// خدمات API لجلب منتجات المتجر والفئات والبائعين
import apiClient from '@/modules/store/api/storeClient'

const BASE = '/store/public'

export const storeProductsApi = {
  getProducts: (params = {}) =>
    apiClient.get(`${BASE}/products`, { params }),

  getFeatured: () =>
    apiClient.get(`${BASE}/products/featured`),

  getProduct: (slug) =>
    apiClient.get(`${BASE}/products/${slug}`),

  getCategories: () =>
    apiClient.get(`${BASE}/categories`, { handleErrorLocally: true }),

  getBrands: () =>
    apiClient.get(`${BASE}/brands`),

  validateCart: (items) =>
    apiClient.post('/store/cart/validate', { items }),

  requestStock: (productId, payload) =>
    apiClient.post(`/store/products/${productId}/stock-request`, payload),
}
