import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import apiClient from '@/api/axios.config';
import { importResult, scheduleProductImport, getImportJob } from '@/modules/products/services/productImport';
import { downloadImportErrors } from '@/modules/products/services/exportDownload';

vi.mock('@/api/axios.config', () => ({ default: { get: vi.fn(), post: vi.fn() } }));

describe('private resumable product imports', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

  it('posts the file once to the implemented import endpoint', async () => {
    const file = new File(['ID,name\n1,fixture'], 'products.csv');
    apiClient.post.mockResolvedValue({ status: 202, data: { data: { id: 42 } } });
    expect(await scheduleProductImport(file)).toEqual({ id: 42 });
    const [path, data, options] = apiClient.post.mock.calls[0];
    expect(path).toBe('export-import/import');
    expect(data.get('file')).toBe(file);
    expect(data.get('model_type')).toBe('products');
    expect([...data.keys()]).toEqual(['file', 'model_type']);
    expect(options.handleErrorsLocally).toBe(true);
  });

  it.each([new File([], 'empty.csv'), new File(['x'], 'bad.exe'), new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'large.csv')])('rejects invalid files before a request', async file => {
    await expect(scheduleProductImport(file)).rejects.toThrow('CSV');
    expect(apiClient.post).not.toHaveBeenCalled();
  });

  it.each([422, 500, undefined])('does not retry or expose the raw POST error %s', async status => {
    apiClient.post.mockRejectedValue({ response: { status, data: { message: 'PRIVATE-RAW' } } });
    await expect(scheduleProductImport(new File(['x'], 'ok.csv'))).rejects.toThrow('راجع سجل المهام');
    expect(apiClient.post).toHaveBeenCalledTimes(1);
  });

  it('does not treat an ambiguous response as a scheduled job', async () => {
    apiClient.post.mockResolvedValue({ status: 200, data: { data: { id: null } } });
    await expect(scheduleProductImport(new File(['x'], 'ok.csv'))).rejects.toThrow('تعذر تأكيد');
  });

  it('polls status by numeric job ID and rejects invalid responses', async () => {
    apiClient.get.mockResolvedValueOnce({ data: { data: { id: 42, status: 'processing', progress: 15 } } });
    expect((await getImportJob(42)).progress).toBe(15);
    expect(apiClient.get).toHaveBeenCalledWith('export-import/42', { handleErrorsLocally: true });
    await expect(getImportJob('../1')).rejects.toThrow();
    apiClient.get.mockResolvedValueOnce({ data: {} });
    await expect(getImportJob(42)).rejects.toThrow();
  });

  it('keeps failed headings, counts and bounded rows without copying CSV or trace data', () => {
    const result = importResult({ status: 'failed', errors: {
      error_code: 'file_changed', success_count: 3, failed_count: 40, details_truncated: true,
      failed_details: Array.from({ length: 100 }, (_, i) => ({ row: i + 1, reason: 'سبب', data: ['PRIVATE'], trace: 'PRIVATE' })),
    } });
    expect(result.failed).toBe(true);
    expect(result.success_count).toBe(3);
    expect(result.failed_details).toHaveLength(20);
    expect(JSON.stringify(result)).not.toContain('PRIVATE');
    expect(result.message).toContain('تغير');
    expect(importResult({ errors: { success_count: -5, failed_count: 'bad', failed_details: {} } }).success_count).toBe(0);
  });

  it('downloads the authenticated errors route and revokes the Blob', async () => {
    vi.useFakeTimers();
    URL.createObjectURL = vi.fn(() => 'blob:errors-fixture');
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    apiClient.get.mockResolvedValue({ data: new Blob(['record,reason\n1,invalid']) });
    await downloadImportErrors(42);
    expect(apiClient.get).toHaveBeenCalledWith('export-import/42/errors', { responseType: 'blob', handleErrorsLocally: true });
    expect(click.mock.instances[0].download).toBe('import_errors_42.csv');
    vi.advanceTimersByTime(60_000);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:errors-fixture');
  });
});
