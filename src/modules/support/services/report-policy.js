export const REPORT_LIMITS = Object.freeze({ message: 2000, notes: 2000, stack: 10000, file: 1024 * 1024, payload: 16384 });
export const safeReportUrl = value => {
  try { const url = new URL(value); return ['http:', 'https:'].includes(url.protocol) ? url.origin : undefined; } catch { return undefined; }
};
export const safeReportText = value => String(value ?? '')
  .replace(/https?:\/\/[^\s<>"']+/gi, match => safeReportUrl(match) || '[REDACTED_URL]')
  .replace(/\b(?:Bearer|Basic)\s+[^\s,;"']+/gi, '[REDACTED_AUTH]')
  .replace(/\b(?:password|passwd|pwd|secret|token|otp|api[-_]?key|authorization|cookie|session[-_]?id)["']?\s*[:=]\s*["']?[^\s,;}\]"'&]+/gi, '[REDACTED]')
  .replace(/\b(?:sk-[A-Za-z0-9_-]{12,}|AIza[A-Za-z0-9_-]{20,}|eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)\b/g, '[REDACTED]')
  .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[REDACTED_EMAIL]');
export function safeReportPayload(input) {
  if (typeof input === 'string') {
    if (new Blob([input]).size > REPORT_LIMITS.payload) throw new Error('Invalid payload');
    input = JSON.parse(input);
  }
  if (!input || typeof input !== 'object') return {};
  const payload = {};
  for (const [key, max] of [['timestamp', 40], ['timezone', 80], ['locale', 20]]) {
    if (typeof input[key] === 'string') payload[key] = safeReportText(input[key]).slice(0, max);
  }
  if (input.screen && typeof input.screen === 'object') {
    payload.screen = {};
    for (const key of ['width', 'height']) if (Number.isInteger(input.screen[key]) && input.screen[key] > 0 && input.screen[key] <= 10000) payload.screen[key] = input.screen[key];
  }
  if (input.request && typeof input.request === 'object') {
    payload.request = {};
    const method = String(input.request.method ?? '').toUpperCase();
    if (['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'].includes(method)) payload.request.method = method;
    if (Number.isInteger(input.request.status) && input.request.status >= 100 && input.request.status <= 599) payload.request.status = input.request.status;
    const url = safeReportUrl(input.request.url); if (url) payload.request.url = url;
  }
  return payload;
}
