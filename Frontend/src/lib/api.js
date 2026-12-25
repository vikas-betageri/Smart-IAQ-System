// Client API wrapper holding access token strictly in JS memory (never localStorage/sessionStorage).
// Automatically performs a single-flight /auth/refresh when an authenticated request gets HTTP 401.

let inMemoryAccessToken = null;
let refreshPromise = null;
let unauthorizedHandler = null;

export function setAccessToken(token) {
  inMemoryAccessToken = token || null;
}

export function getAccessToken() {
  return inMemoryAccessToken;
}

export function setUnauthorizedHandler(fn) {
  unauthorizedHandler = typeof fn === 'function' ? fn : null;
}

async function rawFetch(path, options = {}) {
  const headers = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'SmartIAQ',
    ...(options.headers || {}),
  };

  if (inMemoryAccessToken) {
    headers.Authorization = `Bearer ${inMemoryAccessToken}`;
  }

  const res = await fetch(`/api/v1${path}`, {
    ...options,
    headers,
    credentials: 'include',
  });

  let data = null;
  const text = await res.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { message: text };
    }
  }
  return { res, data };
}

async function attemptTokenRefresh() {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const { res, data } = await rawFetch('/auth/refresh', {
          method: 'POST',
          body: '{}',
        });
        if (res.ok && data?.accessToken) {
          inMemoryAccessToken = data.accessToken;
          return data;
        }
        return null;
      } catch {
        return null;
      } finally {
        refreshPromise = null;
      }
    })();
  }
  return refreshPromise;
}

function shouldSkipRefresh(path) {
  return (
    path.startsWith('/auth/login') ||
    path.startsWith('/auth/register') ||
    path.startsWith('/auth/refresh') ||
    path.startsWith('/auth/logout') ||
    path.startsWith('/auth/forgot-password') ||
    path.startsWith('/auth/reset-password')
  );
}

async function request(path, options = {}, isRetry = false) {
  const { res, data } = await rawFetch(path, options);

  if (res.status === 401 && !isRetry && !shouldSkipRefresh(path)) {
    const refreshed = await attemptTokenRefresh();
    if (refreshed?.accessToken) {
      return request(path, options, true);
    }
    inMemoryAccessToken = null;
    if (unauthorizedHandler) {
      unauthorizedHandler(data?.message || 'Your session expired. Please sign in again.');
    }
  }

  if (!res.ok) {
    const err = new Error(data?.message || `Request failed (${res.status})`);
    err.status = res.status;
    err.code = data?.error || 'request_error';
    err.field = data?.field || null;
    err.data = data;
    throw err;
  }

  return data;
}

export const api = {
  get: (path) => request(path, { method: 'GET' }),
  post: (path, body) => request(path, { method: 'POST', body: JSON.stringify(body || {}) }),
  patch: (path, body) => request(path, { method: 'PATCH', body: JSON.stringify(body || {}) }),
  delete: (path, body) =>
    request(path, body !== undefined ? { method: 'DELETE', body: JSON.stringify(body) } : { method: 'DELETE' }),
};
