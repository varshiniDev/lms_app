import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// In development the React app calls "/api" on its own origin and Vite forwards it to the Node backend,
// so the secure sign-in cookie works exactly as in production (where Node serves both).
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5174,
    proxy: { "/api": { target: process.env.VITE_DEV_API_TARGET || "http://127.0.0.1:8002", changeOrigin: false } },
  },
});
