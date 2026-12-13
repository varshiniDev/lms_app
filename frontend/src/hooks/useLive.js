import { useEffect, useState } from "react";
import api, { errMsg } from "../services/api";
// Today's classes with the server-computed join window (re-checked every 30 seconds)
export function useLive(ms = 30000) {
  const [s, setS] = useState({ data: [], loading: true, error: null });
  useEffect(() => {
    let on = true;
    const load = () => api.get("/live/").then((r) => on && setS({ data: r.data, loading: false, error: null })).catch((e) => on && setS((x) => ({ ...x, loading: false, error: errMsg(e) })));
    load(); const id = setInterval(load, ms); return () => { on = false; clearInterval(id); };
  }, [ms]);
  return s;
}
