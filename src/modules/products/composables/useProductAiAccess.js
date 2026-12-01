import { ref, watch } from 'vue';
import apiClient from '@/api/axios.config';

export function useProductAiAccess(companyId) {
  const canGenerateAiText = ref(false);
  const aiAccessMessage = ref('جارٍ التحقق من إتاحة الذكاء الاصطناعي في باقة الشركة.');
  watch(companyId, async (id, _oldId, onCleanup) => {
    const controller = new AbortController();
    onCleanup(() => controller.abort());
    canGenerateAiText.value = false;
    aiAccessMessage.value = 'جارٍ التحقق من إتاحة الذكاء الاصطناعي في باقة الشركة.';
    if (!id) {
      aiAccessMessage.value = 'اختر شركة نشطة أولاً.';
      return;
    }
    try {
      const response = await apiClient.get('/ai/text-generation/status', {
        signal: controller.signal,
        handleErrorsLocally: true,
      });
      if (controller.signal.aborted) return;
      canGenerateAiText.value = response.data?.data?.enabled === true;
      aiAccessMessage.value = response.data?.data?.message || (canGenerateAiText.value ? '' : 'توليد النصوص بالذكاء الاصطناعي غير متاح في باقة شركتك الحالية.');
    } catch {
      if (!controller.signal.aborted) {
        canGenerateAiText.value = false;
        aiAccessMessage.value = 'تعذر التحقق من إتاحة الذكاء الاصطناعي. يمكنك متابعة حفظ المنتج.';
      }
    }
  }, { immediate: true });
  return { canGenerateAiText, aiAccessMessage };
}
