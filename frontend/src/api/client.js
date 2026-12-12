const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api';

const TOKEN_STORAGE_KEY = 'wedwish_couple_session';

// Track slow requests (e.g. Render free-tier cold start after 15m inactivity)
let inFlightCount = 0;
let slowTimer = null;
let isSlowServer = false;
const slowListeners = new Set();

const notifySlowListeners = (nextState) => {
  if (isSlowServer === nextState) return;
  isSlowServer = nextState;
  slowListeners.forEach((cb) => cb(isSlowServer));
};

const trackRequestStart = () => {
  inFlightCount += 1;
  if (inFlightCount === 1 && !slowTimer) {
    slowTimer = setTimeout(() => {
      if (inFlightCount > 0) notifySlowListeners(true);
    }, 3500);
  }
};

const trackRequestEnd = () => {
  inFlightCount = Math.max(0, inFlightCount - 1);
  if (inFlightCount === 0) {
    if (slowTimer) {
      clearTimeout(slowTimer);
      slowTimer = null;
    }
    notifySlowListeners(false);
  }
};

export const subscribeSlowServer = (listener) => {
  slowListeners.add(listener);
  listener(isSlowServer);
  return () => slowListeners.delete(listener);
};

export class ApiError extends Error {
  constructor(status, code, message, details = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const getStoredSession = () => {
  try {
    const raw = localStorage.getItem(TOKEN_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

export const setStoredSession = (session) => {
  if (!session) {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    return;
  }
  localStorage.setItem(TOKEN_STORAGE_KEY, JSON.stringify(session));
};

let refreshPromise = null;

const attemptTokenRefresh = async () => {
  const current = getStoredSession();
  if (!current?.refreshToken) return null;

  if (!refreshPromise) {
    refreshPromise = fetch(`${API_BASE_URL}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ refreshToken: current.refreshToken })
    })
      .then(async (res) => {
        if (!res.ok) {
          setStoredSession(null);
          return null;
        }
        const data = await res.json();
        setStoredSession(data.session);
        return data.session;
      })
      .catch(() => {
        setStoredSession(null);
        return null;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }

  return refreshPromise;
};

export const apiRequest = async (
  path,
  { method = 'GET', body = null, auth = false, retryOn401 = true } = {}
) => {
  const headers = {};
  if (body !== null) {
    headers['Content-Type'] = 'application/json';
  }

  if (auth) {
    const session = getStoredSession();
    if (session?.accessToken) {
      headers.Authorization = `Bearer ${session.accessToken}`;
    }
  }

  trackRequestStart();
  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      credentials: 'include',
      body: body !== null ? JSON.stringify(body) : undefined
    });
  } finally {
    trackRequestEnd();
  }

  if (response.status === 401 && auth && retryOn401) {
    const refreshed = await attemptTokenRefresh();
    if (refreshed?.accessToken) {
      return apiRequest(path, { method, body, auth, retryOn401: false });
    }
  }

  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    const err = payload?.error;
    throw new ApiError(
      response.status,
      err?.code || 'REQUEST_FAILED',
      err?.message || 'Request failed. Please try again.',
      err?.details || null
    );
  }

  return payload;
};
