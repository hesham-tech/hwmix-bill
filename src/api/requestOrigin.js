// A shared authenticated client must never send session or tenant headers to another origin.
export function assertApiRequestOrigin(config, trustedBase, pageOrigin) {
  try {
    const trusted = new URL(trustedBase, pageOrigin);
    const base = new URL(config.baseURL || trustedBase, pageOrigin);
    const target = new URL(config.url || '', base);
    if (!['http:', 'https:'].includes(trusted.protocol) || base.origin !== trusted.origin
      || target.origin !== trusted.origin || target.username || target.password) throw new Error();
  } catch {
    const error = new Error('تم رفض إرسال طلب المصادقة إلى عنوان خارج خادم API المعتمد.');
    error.code = 'ERR_UNTRUSTED_API_ORIGIN';
    throw error;
  }
}
