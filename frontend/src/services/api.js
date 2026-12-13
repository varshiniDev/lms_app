// HTTP client for the Foundix Node.js API.
// - The access token (15 min) lives only in memory; the refresh token is an httpOnly cookie the browser sends
//   to /api/auth/refresh. When a request gets 401, the token is renewed once (shared by parallel requests)
//   and the request is retried.
// - Success: { data, meta? }. Error: { error: { code, message, details: [{ field, message }] } }.
import axios from "axios";

export const API = import.meta.env.VITE_API_URL || "/api";

let accessToken = null;
let onSignedOut = () => {};
export const setAccessToken = (t) => { accessToken = t; };
export const setSignedOutHandler = (fn) => { onSignedOut = fn; };

const api = axios.create({ baseURL: API, withCredentials: true, timeout: 60000 });

api.interceptors.request.use((c) => {
  if (accessToken) c.headers.Authorization = `Bearer ${accessToken}`;
  return c;
});

let refreshing = null;
/** Get a new access token from the refresh cookie. Resolves to the session, or null if signed out. */
export function refreshSession() {
  if (!refreshing) {
    refreshing = axios.post(`${API}/auth/refresh`, {}, { withCredentials: true })
      .then((r) => { const s = r.data.data; accessToken = s?.accessToken ?? null; return s; })
      .catch(() => { accessToken = null; return null; })
      .finally(() => { refreshing = null; });
  }
  return refreshing;
}

api.interceptors.response.use((r) => r, async (e) => {
  const orig = e.config;
  if (e.response?.status === 401 && orig && !orig._retry && !orig.url.startsWith("/auth/")) {
    orig._retry = true;
    const s = await refreshSession();
    if (s) return api(orig);
    onSignedOut();
  }
  return Promise.reject(e);
});

export default api;

/** Unwrap { data } from a response. */
export const unwrap = (r) => r.data.data;

/** One readable message for any failed request. */
export function errMsg(e) {
  if (!e?.response) return "Cannot reach the server. Check your internet connection and try again.";
  const err = e.response.data?.error;
  if (err?.message) {
    const first = err.details?.find((d) => d.message)?.message;
    return err.code === "VALIDATION_ERROR" && first && err.details.length === 1 ? first : err.message;
  }
  if (e.response.status === 429) return "Too many attempts. Please wait a few minutes and try again.";
  return `Server error (${e.response.status}). Please try again.`;
}

/** { field: message } from a validation error, for showing under each input. */
export const fieldErrors = (e) => Object.fromEntries((e?.response?.data?.error?.details || []).filter((d) => d.field).map((d) => [d.field, d.message]));
