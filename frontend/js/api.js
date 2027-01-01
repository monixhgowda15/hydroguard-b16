/**
 * HydroGuard B16 — Centralized Fetch & WebSocket API Wrapper
 * All backend calls live here so UI modules stay clean and never mock server math.
 */

const JSON_HEADERS = { "Content-Type": "application/json" };
const ADMIN_TOKEN_KEY = "hydroguard_admin_token";

let unauthorizedHandler = null;

export function getAdminToken() {
  try {
    return window.sessionStorage.getItem(ADMIN_TOKEN_KEY) || "";
  } catch {
    return "";
  }
}

export function setAdminToken(token) {
  try {
    if (token) window.sessionStorage.setItem(ADMIN_TOKEN_KEY, token);
    else window.sessionStorage.removeItem(ADMIN_TOKEN_KEY);
  } catch {
    // Ignore storage errors in restricted browsing modes
  }
}

export function clearAdminToken() {
  setAdminToken("");
}

export function setUnauthorizedHandler(fn) {
  unauthorizedHandler = typeof fn === "function" ? fn : null;
}

async function request(path, options = {}) {
  const { skipAuthReset = false, headers = {}, ...rest } = options;
  const token = getAdminToken();
  const mergedHeaders = {
    ...(rest.body ? JSON_HEADERS : {}),
    ...(token ? { "X-Admin-Token": token } : {}),
    ...headers,
  };

  const resp = await fetch(path, {
    ...rest,
    headers: mergedHeaders,
  });

  if (!resp.ok) {
    let message = `HTTP ${resp.status}`;
    try {
      const errData = await resp.json();
      if (errData && errData.detail) {
        message = typeof errData.detail === "string"
          ? errData.detail
          : JSON.stringify(errData.detail);
      }
    } catch {
      // Keep default status text
    }
    if (resp.status === 401 && !skipAuthReset) {
      clearAdminToken();
      if (unauthorizedHandler) unauthorizedHandler(message);
    }
    throw new Error(message);
  }
  return resp.json();
}

export function buildWhatsAppUrl(message) {
  return `https://wa.me/?text=${encodeURIComponent(String(message ?? ""))}`;
}

export const api = {
  getHealth: () => request("/api/health"),
  getPresets: () => request("/api/presets"),
  getFirmware: () => request("/api/firmware"),
  getSurveySummary: () => request("/api/survey/summary"),

  getReports: ({ siteId = "" } = {}) => {
    const params = new URLSearchParams();
    if (siteId) params.set("site_id", siteId);
    const qs = params.toString();
    return request(`/api/reports${qs ? "?" + qs : ""}`);
  },

  createReport: (payload) =>
    request("/api/reports", { method: "POST", body: JSON.stringify(payload) }),

  verifyReport: (id) =>
    request(`/api/reports/${encodeURIComponent(id)}/verify`, { method: "PATCH" }),

  deleteReport: (id) =>
    request(`/api/reports/${encodeURIComponent(id)}`, { method: "DELETE" }),

  submitFeedback: (payload) =>
    request("/api/feedback", { method: "POST", body: JSON.stringify(payload) }),

  getFeedbackSummary: () => request("/api/feedback/summary"),

  deleteFeedback: (id) =>
    request(`/api/feedback/${encodeURIComponent(id)}`, { method: "DELETE" }),

  adminLogin: (pin) =>
    request("/api/admin/login", {
      method: "POST",
      body: JSON.stringify({ pin }),
      skipAuthReset: true,
    }),

  adminLogout: () =>
    request("/api/admin/logout", { method: "POST", skipAuthReset: true }),

  getAdminStatus: () =>
    request("/api/admin/status", { skipAuthReset: true }),

  analyzeWater: (payload) =>
    request("/api/analyze", { method: "POST", body: JSON.stringify(payload) }),

  simulateFiltration: (payload) =>
    request("/api/simulate", { method: "POST", body: JSON.stringify(payload) }),

  estimateMaintenance: (payload) =>
    request("/api/maintenance/estimate", { method: "POST", body: JSON.stringify(payload) }),

  getHardwareStatus: () => request("/api/hardware/status"),

  configHardware: (payload) =>
    request("/api/hardware/config", { method: "POST", body: JSON.stringify(payload) }),

  randomizeSample: () =>
    request("/api/hardware/randomize", { method: "POST" }),

  getLogs: ({ siteId = "", dataSource = "" } = {}) => {
    const params = new URLSearchParams();
    if (siteId) params.set("site_id", siteId);
    if (dataSource) params.set("data_source", dataSource);
    const qs = params.toString();
    return request(`/api/logs${qs ? "?" + qs : ""}`);
  },

  createLog: (payload) =>
    request("/api/logs", { method: "POST", body: JSON.stringify(payload) }),

  deleteLog: (id) =>
    request(`/api/logs/${encodeURIComponent(id)}`, { method: "DELETE" }),

  getSites: () => request("/api/sites"),

  createSite: (payload) =>
    request("/api/sites", { method: "POST", body: JSON.stringify(payload) }),

  updateSite: (siteId, payload) =>
    request(`/api/sites/${encodeURIComponent(siteId)}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  deleteSite: (siteId) =>
    request(`/api/sites/${encodeURIComponent(siteId)}`, {
      method: "DELETE",
    }),
};

// Module-level singleton handle so only ONE WebSocket telemetry connection exists globally.
let activeStreamStop = null;

/**
 * Open a resilient singleton 1 Hz WebSocket telemetry stream to /ws/telemetry
 * with exponential backoff (1.5s -> 8s max) and clean timer teardown.
 * Returns a stop() function to close cleanly.
 */
export function connectTelemetryStream({ onPacket, onState }) {
  if (activeStreamStop) {
    activeStreamStop();
  }

  let closedByUser = false;
  let socket = null;
  let reconnectTimer = null;
  let attempt = 0;

  const clearReconnect = () => {
    if (reconnectTimer !== null) {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  };

  const scheduleReconnect = () => {
    if (closedByUser || reconnectTimer !== null) return;
    const delay = Math.min(8000, 1500 + attempt * 1300);
    attempt = Math.min(attempt + 1, 6);
    reconnectTimer = window.setTimeout(() => {
      reconnectTimer = null;
      open();
    }, delay);
  };

  const open = () => {
    if (closedByUser) return;
    clearReconnect();
    const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
    const wsUrl = `${proto}//${window.location.host}/ws/telemetry`;
    if (onState) onState("connecting");

    try {
      socket = new WebSocket(wsUrl);
    } catch {
      if (onState) onState("disconnected");
      scheduleReconnect();
      return;
    }

    socket.addEventListener("open", () => {
      attempt = 0;
      clearReconnect();
      if (onState) onState("connected");
    });

    socket.addEventListener("message", (event) => {
      try {
        const packet = JSON.parse(event.data);
        if (onPacket) onPacket(packet);
      } catch {
        // Ignore malformed frame safely
      }
    });

    socket.addEventListener("close", () => {
      socket = null;
      if (closedByUser) return;
      if (onState) onState("disconnected");
      scheduleReconnect();
    });

    socket.addEventListener("error", () => {
      if (onState) onState("disconnected");
      if (socket && socket.readyState !== WebSocket.CLOSED && socket.readyState !== WebSocket.CLOSING) {
        socket.close();
      }
    });
  };

  const stop = () => {
    closedByUser = true;
    clearReconnect();
    window.removeEventListener("beforeunload", stop);
    if (socket) {
      const old = socket;
      socket = null;
      try {
        old.close();
      } catch {
        // Ignore already-closed socket
      }
    }
    if (activeStreamStop === stop) {
      activeStreamStop = null;
    }
  };

  activeStreamStop = stop;
  window.addEventListener("beforeunload", stop, { once: true });
  open();

  return stop;
}
