/** Preserve attempt keys across retries and accept the legacy agent header. */
export function applyIdempotencyHeaders(config) {
  const headers = config.headers ||= {};
  const names = ['x-idempotency-key', 'idempotency-key'];
  if (config.skipIdempotency) {
    for (const name of names) headers.delete?.(name);
    for (const name of Object.keys(headers)) if (names.includes(name.toLowerCase())) delete headers[name];
    return config;
  }
  if (!['post', 'put', 'patch', 'delete'].includes(String(config.method).toLowerCase())) return config;
  const present = names.some(name => headers.has?.(name) || Object.keys(headers).some(key => key.toLowerCase() === name));
  if (!present) headers['X-Idempotency-Key'] = crypto.randomUUID();
  return config;
}
