/**
 * Client for the portal REST API. All calls degrade gracefully:
 * if the server is unavailable, callers fall back to local storage.
 */
const DEVICE_KEY = "vs:device-id";

function getDeviceId() {
  try {
    let id = window.localStorage.getItem(DEVICE_KEY);
    if (!id) {
      id = `dev-${Math.random().toString(36).slice(2)}-${Date.now().toString(36)}`;
      window.localStorage.setItem(DEVICE_KEY, id);
    }
    return id;
  } catch {
    return "";
  }
}

async function request(path, options = {}) {
  const { method = "GET", body, timeout = 6000 } = options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const res = await fetch(path, {
      method,
      credentials: "same-origin",
      headers: {
        Accept: "application/json",
        "X-Device-Id": getDeviceId(),
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = { error: text };
    }
    return { ok: res.ok, status: res.status, data };
  } catch {
    return { ok: false, status: 0, data: { error: "Сервер недоступен" }, offline: true };
  } finally {
    clearTimeout(timer);
  }
}

export const api = {
  get: (path) => request(path),
  post: (path, body) => request(path, { method: "POST", body }),
  patch: (path, body) => request(path, { method: "PATCH", body }),
  del: (path, body) => request(path, { method: "DELETE", body }),
};

// Auth
export const authApi = {
  config: () => api.get("/api/auth/config"),
  me: () => api.get("/api/auth/me"),
  register: (payload) => api.post("/api/auth/register", payload),
  login: (payload) => api.post("/api/auth/login", payload),
  logout: () => api.post("/api/auth/logout"),
};

// Resources
export const favoritesApi = {
  list: () => api.get("/api/favorites"),
  toggle: (projectId) => api.post("/api/favorites/toggle", { projectId }),
  clear: () => api.del("/api/favorites"),
};

export const ordersApi = {
  list: () => api.get("/api/orders"),
  create: (payload) => api.post("/api/orders", payload),
  update: (id, payload) => api.patch(`/api/orders/${encodeURIComponent(id)}`, payload),
  remove: (id) => api.del(`/api/orders/${encodeURIComponent(id)}`),
};

export const chatApi = {
  list: () => api.get("/api/chat"),
  save: (message) => api.post("/api/chat", message),
  clear: () => api.del("/api/chat"),
};

export const reviewsApi = {
  list: () => api.get("/api/reviews"),
  create: (payload) => api.post("/api/reviews", payload),
};

export const assistantApi = {
  search: (query) => api.post("/api/assistant/search", { query }),
};
