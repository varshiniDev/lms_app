import pino from "pino";
import { env } from "./env.js";

// Never log credentials or tokens.
const redact = {
  paths: ["req.headers.authorization", "req.headers.cookie", 'res.headers["set-cookie"]', "*.password", "*.currentPassword", "*.newPassword", "*.refreshToken", "*.accessToken"],
  censor: "[redacted]",
};

export const logger = pino({
  level: env.LOG_LEVEL,
  redact,
  base: { app: "foundix-lms" },
  ...(env.NODE_ENV === "development" ? { transport: { target: "pino-pretty", options: { translateTime: "SYS:HH:MM:ss", ignore: "pid,hostname,app" } } } : {}),
});
