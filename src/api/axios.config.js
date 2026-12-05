import axios from 'axios';
import notificationManager from '@/services/notificationManager';
import router from '@/router';
import { createRequestCache } from './requestCache';
import { applyIdempotencyHeaders } from './idempotencyHeaders';
import { assertApiRequestOrigin } from './requestOrigin';

// Preventing multiple 401 notices
let last401Time = 0;
const DEBOUNCE_TIME = 3000; // 3 seconds

/**
 * Axios Instance Configuration
 * مركزي لكل API calls
 */
export const resolveBaseUrl = () => {
  let url = (import.meta.env.VITE_API_BASE_URL || import.meta.env.VITE_API_URL || '/api/v1').trim();
  if (url.endsWith('/')) url = url.slice(0, -1);
  if (!url.endsWith('/api/v1')) {
    if (url.endsWith('/api')) {
      url = `${url}/v1`;
    } else {
      url = `${url}/api/v1`;
    }
  }
  return url;
};

const apiClient = axios.create({
  baseURL: resolveBaseUrl(),
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'Accept-Language': 'ar',
  },
  withCredentials: false,
});

const requestCache = createRequestCache(axios.getAdapter(apiClient.defaults.adapter));
apiClient.defaults.adapter = requestCache.adapter;
export const clearRequestCache = requestCache.clear;
if (typeof window !== 'undefined') window.addEventListener('focus', clearRequestCache);

/**
 * Request Interceptor
 * إضافة token وتحديد content-type
 */
apiClient.interceptors.request.use(
  async config => {
    // Strip redundant v1/ prefix from URL if present (since baseURL already includes /v1)
    if (config.url) {
      if (config.url.startsWith('v1/')) {
        config.url = config.url.substring(3);
      } else if (config.url.startsWith('/v1/')) {
        config.url = config.url.substring(4);
      }
    }

    assertApiRequestOrigin(config, apiClient.defaults.baseURL, window.location.origin);
    // Check both storage options
    const token = sessionStorage.getItem('token') || localStorage.getItem('token');

    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }

    // Add Company & Branch IDs
    try {
      const { useUserStore } = await import('@/stores/user');
      const { useBranchStore } = await import('@/stores/branch');
      
      const userStore = useUserStore();
      const branchStore = useBranchStore();

      if (userStore.currentUser?.active_company_id) {
        config.headers['X-Company-Id'] = userStore.currentUser.active_company_id;
      }

      if (branchStore.activeBranchId) {
        config.headers['X-Branch-Id'] = branchStore.activeBranchId;
      }
    } catch (e) {
      // Silent fail if stores are not ready
    }

    // Keep both protocol names compatible; a retry retains the original attempt key.
    applyIdempotencyHeaders(config);

    // لو FormData، خلي axios يحدد content-type تلقائياً
    if (config.data instanceof FormData) {
      delete config.headers['Content-Type'];
    } else {
      config.headers['Content-Type'] = 'application/json';
    }

    return config;
  },
  error => Promise.reject(error)
);

apiClient.interceptors.response.use(
  async response => {
    // Global User State Sync (Balance, etc.)
    // We check if the response contains the 'auth' context we added in the backend helper
    if (!response.config?.referenceCacheHit && response.data?.auth?.user) {
      try {
        const { useUserStore } = await import('@/stores/user');
        const userStore = useUserStore();
        
        // Instant update if the ID matches current user
        if (userStore.currentUser && response.data.auth.user.id === userStore.currentUser.id) {
          userStore.updateUser(response.data.auth.user);
        }
      } catch (e) {
        // Silent fail if store or data is not ready
      }
    }
    return response;
  },
  error => {
    // Local origin validation is not a failed server request or an error-report submission.
    if (error?.code === 'ERR_UNTRUSTED_API_ORIGIN') return Promise.reject(error);
    // 0. Ignore canceled requests (e.g. AbortController)
    if (axios.isCancel(error)) {
      return Promise.reject(error);
    }
    // Store screens render their own retry/error state. Session expiry still uses central cleanup.
    if (error.config?.handleErrorsLocally && error?.response?.status !== 401) {
      return Promise.reject(error);
    }

    // 503: Service Unavailable
    if (error?.response?.status === 503) {
      if (router.currentRoute.value?.name !== 'service-unavailable') {
        router.push({ name: 'service-unavailable' }).catch(() => {
          window.location.href = '/service-unavailable';
        });
      }
      return Promise.reject(error);
    }

    // 401: Unauthorized - Token expired
    if (error?.response?.status === 401 || error?.response?.data?.message === 'Unauthenticated.') {
        if (/(^|\/)login(?:\?|$)/.test(error.config?.url || '')) {
          notificationManager.error(error.response?.data?.message || 'بيانات تسجيل الدخول غير صحيحة.');
          return Promise.reject(error);
        }
      // Avoid spamming notifications
      const now = Date.now();
      if (now - last401Time > DEBOUNCE_TIME) {
        last401Time = now;
        const message = error?.response?.data?.message;
        if (message && message !== 'Unauthenticated.') {
          notificationManager.error(message, { code: 'UNAUTHENTICATED', domain: 'system', severity: 'high' });
        } else {
          notificationManager.warning('جلستك انتهت. من فضلك سجل دخول مرة أخرى.', { code: 'SESSION_EXPIRED', domain: 'system', severity: 'high' });
        }
      }

      // Use authStore.logout for centralized cleanup
      import('@/stores/auth')
        .then(m => {
          const authStore = m.useStore ? m.useStore() : m.useAuthStore();
          if (authStore && authStore.logout) {
            authStore.logout({ revoke: false, preserveCart: router.currentRoute.value.path.startsWith('/store'), sessionExpired: true });
          }
        })
        .catch(() => {
          // Fallback if store import fails
          sessionStorage.removeItem('token');
          localStorage.removeItem('token');
          router
            .push({
              path: '/login',
              query: { sessionExpired: 1 },
            })
            .catch(err => {
              // If router fails (e.g. before app init), fallback is unavoidable
              console.error('Router push failed:', err);
              window.location.href = '/login?sessionExpired=1';
            });
        });

      return Promise.reject(error);
    }

    // 403: Forbidden - No permission
    if (error?.response?.status === 403) {
      const serverMessage = error?.response?.data?.message;
      const errorCode = error?.response?.data?.error_code;

      if (errorCode === 'SUBSCRIPTION_LIMIT_REACHED') {
        const resource = error?.response?.data?.errors?.resource || 'resources';
        import('@/stores/appState').then(m => {
          const appState = m.useappState();
          appState.openSaasLimit(resource, serverMessage);
        });
      } else {
        notificationManager.error(serverMessage || 'ليس لديك صلاحية للوصول إلى هذا المورد.', { code: 'FORBIDDEN', domain: 'security', severity: 'high' });
        if (error.config?.method?.toLowerCase() === 'get') {
          router.push({
            path: '/app/forbidden',
            query: { message: serverMessage },
          });
        }
      }
      return Promise.reject(error);
    }

    // 422: Validation Error
    if (error?.response?.status === 422) {
      return Promise.reject(error);
    }

    // 429: Too Many Requests
    if (error?.response?.status === 429) {
      notificationManager.error('لقد تجاوزت حد الطلبات المسموح به. من فضلك انتظر قليلاً.', { code: 'TOO_MANY_REQUESTS', domain: 'system', duration: 10000 });
      return Promise.reject(error);
    }

    // 404: Not Found
    if (error?.response?.status === 404) {
      // Allow components to handle 404 locally (e.g., showing a not found UI) without global interruption
      return Promise.reject(error);
    }

    // 400: Bad Request & 500+ Server Errors OR Connection Failures (status 0)
    if (error?.response?.status === 400 || error?.response?.status >= 500 || !error.response) {
      const isConnectivityError = !error.response || error.code === 'ERR_NETWORK' || error.message === 'Network Error';

      // Silent logging to background
      import('@/utils/logger').then(({ default: logger }) => {
        logger.reportError({
          message: `API Error: ${(error.config?.method || 'unknown').toUpperCase()} ${error.config?.url || 'unknown'} (${error.response?.status || 'Network'})`,
          type: 'api_error',
          severity: error.response?.status >= 500 ? 'high' : 'medium',
          payload: {
            status: error.response?.status,
            config: {
              url: error.config?.url,
              method: error.config?.method,
              params: error.config?.params,
              data: error.config?.data,
            },
            responseData: error.response?.data,
          },
        });
      });

      // Recoverable views can render their own retry UI without a blocking report dialog.
      // Background logging above remains enabled; auth and service-unavailable handling is unchanged.
      if (!error.config?.handleErrorLocally) {
        // Silent logging to background without interactive screen capture
        import('@/modules/support/services/error-collector').then(module => {
          module.collectErrorInfo(error, {
            type: error?.response?.status === 400 ? 'bad_request' : isConnectivityError ? 'connectivity_error' : 'server_error',
            isConnectivityError,
            captureScreenshot: false,
            request: {
              method: error?.config?.method?.toUpperCase(),
              url: error?.config?.url,
              params: error?.config?.params,
              data: error?.config?.data,
            },
            extraData: {
              status: error?.response?.status || 0,
              code: error?.code,
              serverMessage: error?.response?.data?.message,
              serverResponse: error?.response?.data,
            },
          }).then(info => {
            import('@/stores/appState').then(storeModule => {
              const appState = storeModule.useappState();
              appState.pendingReport = info;
              appState.isCapturing = false;
            });
          }).catch(err => {
            console.error('[AxiosInterceptor] Log error info failed:', err);
          });
        });
      }
    } else {
      // 409: Conflict
      if (error?.response?.status === 409) {
        // Skip toast if it's the "user exists" scenario which is handled by UI dialogs
        if (error?.response?.data?.data?.user_exists) {
          return Promise.reject(error);
        }
      }

      // Fallback for any other error status code not explicitly handled
      const fallbackMessage = error?.response?.data?.message || error?.message || 'حدث خطأ غير متوقع.';
      notificationManager.error(fallbackMessage, { code: 'UNEXPECTED_ERROR', domain: 'system' });
    }

    return Promise.reject(error);
  }
);

export default apiClient;
