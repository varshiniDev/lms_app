import { createContext, useCallback, useContext, useEffect, useState } from "react";
import api, { refreshSession, setAccessToken, setSignedOutHandler, unwrap } from "../services/api";

const Ctx = createContext(null);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);

  const signedOut = useCallback(() => { setAccessToken(null); setUser(null); }, []);

  // On page load: the refresh cookie (if any) restores the session without asking for the password again.
  useEffect(() => {
    setSignedOutHandler(signedOut);
    refreshSession().then((s) => setUser(s?.user ?? null)).finally(() => setReady(true));
  }, [signedOut]);

  const login = async (username, password) => {
    const s = unwrap(await api.post("/auth/login", { username: username.trim(), password }));
    setAccessToken(s.accessToken);
    setUser(s.user);
    return s.user;
  };

  const logout = async () => {
    try { await api.post("/auth/logout"); } catch { /* signed out locally anyway */ }
    signedOut();
  };

  const changePassword = async (currentPassword, newPassword) => {
    await api.post("/auth/change-password", { currentPassword, newPassword });
    setUser(unwrap(await api.get("/auth/me")));
  };

  const setAvatar = (avatarUrl) => setUser((u) => (u ? { ...u, avatarUrl } : u));
  return <Ctx.Provider value={{ user, ready, login, logout, changePassword, setAvatar }}>{children}</Ctx.Provider>;
}
