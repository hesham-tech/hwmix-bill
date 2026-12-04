import axios from 'axios';
import { resolveBaseUrl } from '../axios.config';
import { REPORT_LIMITS, safeReportPayload, safeReportText, safeReportUrl } from '@/modules/support/services/report-policy';

export class ErrorReportFailure extends Error {
  constructor(status = 0, requestId = null, retryAfter = 0) {
    super(({ 413: 'حجم التقرير أكبر من الحد المسموح.', 422: 'راجع بيانات التقرير والصورة: JPEG أو PNG حتى 1MB ومليوني بكسل.', 429: 'تم تجاوز حد البلاغات؛ يرجى الانتظار ثم المحاولة مجددًا.', 503: 'تعذر حفظ التقرير الآن؛ حاول لاحقًا.' })[status] || 'تعذر إكمال الطلب الآن.');
    this.name = 'ErrorReportFailure'; this.status = status;
    this.requestId = typeof requestId === 'string' && /^[a-f0-9-]{36}$/.test(requestId) ? requestId : null;
    this.retryAfter = Math.min(3600, Math.max(0, Number(retryAfter) || 0));
  }
}
const failure = error => error instanceof ErrorReportFailure ? error : new ErrorReportFailure(Number(error?.response?.status) || 0, error?.response?.data?.request_id, error?.response?.headers?.['retry-after']);
class ErrorReportService {
  constructor() {
    this.resource = 'error-reports';
    this.client = axios.create({ baseURL: resolveBaseUrl(), timeout: 15000, headers: { Accept: 'application/json' } });
    this.client.interceptors.request.use(config => {
      const token = sessionStorage.getItem('token') || localStorage.getItem('token');
      if (token) config.headers.Authorization = `Bearer ${token}`;
      if (config.data instanceof FormData) delete config.headers['Content-Type'];
      return config;
    });
  }
  async submit(reportData) {
    try {
      if (!reportData || !String(reportData.message ?? '').trim() || String(reportData.user_notes ?? '').length > REPORT_LIMITS.notes) throw new ErrorReportFailure(422);
      let payload;
      try { payload = safeReportPayload(reportData.payload); } catch { throw new ErrorReportFailure(422); }
      const data = {
        message: safeReportText(reportData.message).slice(0, REPORT_LIMITS.message),
        stack_trace: safeReportText(reportData.stack_trace).slice(0, REPORT_LIMITS.stack),
        user_notes: safeReportText(reportData.user_notes), url: safeReportUrl(reportData.url),
        browser: safeReportText(reportData.browser).slice(0, 120), os: safeReportText(reportData.os).slice(0, 120),
        type: ['error', 'warning', 'crash', 'feedback', 'suggestion'].includes(reportData.type) ? reportData.type : 'error',
        severity: ['low', 'medium', 'high', 'critical'].includes(reportData.severity) ? reportData.severity : 'medium',
        payload: JSON.stringify(payload),
      };
      const form = new FormData();
      for (const [key, value] of Object.entries(data)) if (value !== undefined && value !== null) form.append(key, value);
      const image = Object.prototype.hasOwnProperty.call(reportData, 'screenshot') ? reportData.screenshot : reportData.autoScreenshot;
      const file = Array.isArray(image) ? image[0] : image;
      if (file) {
        if (!(file instanceof Blob) || file.size > REPORT_LIMITS.file || !['image/jpeg', 'image/png'].includes(file.type)) throw new ErrorReportFailure(422);
        form.append('screenshot', file, file.type === 'image/png' ? 'report.png' : 'report.jpg');
      }
      const { data: result } = await this.client.post(this.resource, form);
      const id = result?.report_id;
      if (!((typeof id === 'number' || (typeof id === 'string' && /^[0-9]+$/.test(id))) && Number.isSafeInteger(Number(id)) && Number(id) > 0)) throw new ErrorReportFailure(503, result?.request_id);
      return result;
    } catch (error) { throw failure(error); }
  }
  async list(params = {}) { try { return (await this.client.get(this.resource, { params })).data; } catch (error) { throw failure(error); } }
  async updateStatus(id, status) { try { return (await this.client.patch(`${this.resource}/${this.id(id)}`, { status })).data; } catch (error) { throw failure(error); } }
  id(id) { if (!Number.isSafeInteger(Number(id)) || Number(id) < 1) throw new ErrorReportFailure(422); return Number(id); }
  async screenshot(id) {
    try {
      const response = await this.client.get(`${this.resource}/${this.id(id)}/screenshot`, { responseType: 'blob' });
      if (!(response.data instanceof Blob) || response.data.type !== 'image/jpeg' || response.data.size > REPORT_LIMITS.file) throw new ErrorReportFailure(503);
      return response.data;
    } catch (error) { throw failure(error); }
  }
}
export default new ErrorReportService();
