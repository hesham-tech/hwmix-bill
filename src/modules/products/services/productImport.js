import apiClient from '@/api/axios.config';

const messages = {
  unsupported_type: 'هذا النوع من الاستيراد غير مدعوم.',
  invalid_branch: 'اختر فرعًا صالحًا قبل الاستيراد.',
  file_changed: 'تغير ملف الاستيراد. راجع المهمة قبل إعادة المحاولة.',
  legacy_import_requires_review: 'هذه مهمة قديمة تحتاج مراجعة المنتجات المستوردة قبل إعادة تنفيذها.',
  file_unavailable: 'ملف الاستيراد غير متاح. تواصل مع مسؤول النظام.',
  import_failed: 'توقفت المعالجة. تم حفظ نتائج السجلات المنتهية لمراجعتها واستئنافها بأمان.',
  worker_failed: 'توقف عامل الاستيراد. راجع المهمة مع مسؤول النظام.',
};

export function importResult(job) {
  const errors = job?.errors || {};
  const count = value => Number.isSafeInteger(Number(value)) && Number(value) > 0 ? Number(value) : 0;
  return {
    success_count: count(errors.success_count), failed_count: count(errors.failed_count),
    failed_details: (Array.isArray(errors.failed_details) ? errors.failed_details : []).slice(0, 20)
      .filter(row => row && Number.isSafeInteger(Number(row.row)) && Number(row.row) > 0)
      .map(row => ({ row: Number(row.row), reason: typeof row.reason === 'string' ? row.reason.slice(0, 250) : 'تعذرت معالجة السجل.' })),
    details_truncated: !!errors.details_truncated,
    failed: job?.status === 'failed',
    message: messages[errors.error_code] || (job?.status === 'failed' ? 'لم تكتمل عملية الاستيراد. راجع ملخص النتائج.' : ''),
  };
}

export async function scheduleProductImport(file) {
  if (!(file instanceof File) || !/\.csv$/i.test(file.name) || file.size === 0 || file.size > 10 * 1024 * 1024) {
    throw new Error('اختر ملف CSV غير فارغ بحد أقصى 10 ميجا.');
  }
  const data = new FormData();
  data.append('file', file);
  data.append('model_type', 'products');
  try {
    const response = await apiClient.post('export-import/import', data, { handleErrorsLocally: true });
    const job = response.data?.data;
    if (response.status !== 202 || !Number.isSafeInteger(Number(job?.id)) || Number(job.id) <= 0) throw new Error();
    return job;
  } catch {
    // A lost POST response may still have scheduled a job. Never automatically resubmit it.
    throw new Error('تعذر تأكيد جدولة الاستيراد. راجع سجل المهام قبل رفع الملف مرة أخرى.');
  }
}

export async function getImportJob(id) {
  if (!/^[1-9]\d*$/.test(String(id))) throw new Error('Invalid import job');
  const response = await apiClient.get(`export-import/${id}`, { handleErrorsLocally: true });
  const job = response.data?.data;
  if (!job || !['pending', 'processing', 'completed', 'failed'].includes(job.status)) throw new Error('Invalid import status');
  return job;
}
