import fs from "node:fs";
import path from "node:path";
import express from "express";
import helmet from "helmet";
import cors from "cors";
import compression from "compression";
import cookieParser from "cookie-parser";
import { pinoHttp } from "pino-http";
import { env } from "./config/env.js";
import { logger } from "./config/logger.js";
import { apiLimiter } from "./middleware/rateLimit.js";
import { errorHandler, notFoundHandler } from "./middleware/errors.js";
import apiRoutes from "./routes/index.js";

// Android app (Capacitor) origins are always allowed in addition to CORS_ORIGINS.
const NATIVE_ORIGINS = ["https://localhost", "capacitor://localhost", "http://localhost"];

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", env.TRUST_PROXY);

  app.use(pinoHttp({
    logger,
    autoLogging: { ignore: (req) => req.url === "/api/health" },
    customLogLevel: (_req, res, err) => (err || res.statusCode >= 500 ? "error" : res.statusCode >= 400 ? "warn" : "info"),
    serializers: { req: (r) => ({ method: r.method, url: r.url }), res: (r) => ({ statusCode: r.statusCode }) },
  }));
  app.use(helmet({
    crossOriginResourcePolicy: { policy: "same-site" },
    contentSecurityPolicy: {
      directives: {
        "default-src": ["'self'"],
        "img-src": ["'self'", "data:", "blob:"],
        "style-src": ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
        "font-src": ["'self'", "data:", "https://fonts.gstatic.com"],
        "connect-src": ["'self'"],
        "frame-src": ["'self'", "https://www.youtube-nocookie.com", "https://www.youtube.com", "https://drive.google.com", "https://iframe.mediadelivery.net", "https://player.vimeo.com"],
        "media-src": ["'self'", "blob:", "https:"],
      },
    },
  }));
  const allowed = new Set([...env.corsOrigins, ...NATIVE_ORIGINS]);
  app.use("/api", cors({
    origin: (origin, cb) => cb(null, !origin || allowed.has(origin)),
    credentials: true,
    allowedHeaders: ["Content-Type", "Authorization", "X-Client-Type"],
    maxAge: 600,
  }));
  app.use(compression());
  app.use(express.json({ limit: "1mb" }));
  app.use(cookieParser());

  app.use("/api", apiLimiter, apiRoutes);
  app.use("/api", notFoundHandler);

  // Production on Hostinger: the same Node app serves the built React app (one process, same origin).
  if (env.SERVE_FRONTEND) {
    const dist = path.resolve(env.ROOT_DIR, env.FRONTEND_DIST);
    if (fs.existsSync(path.join(dist, "index.html"))) {
      app.use(express.static(dist, { index: false, maxAge: "7d", setHeaders: (res, file) => { if (file.endsWith("index.html")) res.setHeader("Cache-Control", "no-cache"); } }));
      app.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile(path.join(dist, "index.html"), { headers: { "Cache-Control": "no-cache" } }));
    } else {
      logger.warn({ dist }, "SERVE_FRONTEND is on but the frontend build was not found");
    }
  }

  app.use(errorHandler);
  return app;
}
