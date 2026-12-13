// Loads and validates environment variables once. The app refuses to start with a bad config.
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { z } from "zod";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const file = process.env.NODE_ENV === "test" ? ".env.test" : ".env";
dotenv.config({ path: path.join(root, file), quiet: true });

const bool = (def) => z.enum(["true", "false", "1", "0"]).default(def ? "true" : "false").transform((v) => v === "true" || v === "1");

const schema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().int().min(0).default(8002),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  APP_TIMEZONE: z.string().default("Asia/Kolkata"),

  DB_HOST: z.string().default("127.0.0.1"),
  DB_PORT: z.coerce.number().int().default(3306),
  DB_NAME: z.string().min(1),
  DB_USER: z.string().min(1),
  DB_PASSWORD: z.string().default(""),
  DB_CONNECTION_LIMIT: z.coerce.number().int().min(1).max(50).default(10),

  JWT_ACCESS_SECRET: z.string().min(32, "JWT_ACCESS_SECRET must be at least 32 characters"),
  JWT_ACCESS_TTL: z.string().default("15m"),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(7),
  LOGIN_MAX_ATTEMPTS: z.coerce.number().int().min(3).max(20).default(5),
  LOGIN_LOCK_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),

  CORS_ORIGINS: z.string().default(""),
  TRUST_PROXY: z.coerce.number().int().min(0).default(1),
  COOKIE_SECURE: bool(process.env.NODE_ENV === "production"),

  SERVE_FRONTEND: bool(false),
  FRONTEND_DIST: z.string().default("../frontend/dist"),

  // Uploaded study materials and assignment files (kept outside any public folder; served only after a permission check)
  UPLOAD_DIR: z.string().default("uploads"),
  MAX_UPLOAD_MB: z.coerce.number().int().min(1).max(100).default(25),

  // Shared hosting without a terminal: set up / upgrade the database when the app starts
  AUTO_MIGRATE: bool(false), // apply pending migrations + built-in user levels + first admin (from ADMIN_*)
  AUTO_SEED_COURSES: bool(false), // load the course catalogue once, only while the courses table is empty
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  const lines = parsed.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`).join("\n");
  // eslint-disable-next-line no-console
  console.error(`Invalid configuration in ${file}:\n${lines}`);
  process.exit(1);
}

export const env = Object.freeze({
  ...parsed.data,
  ROOT_DIR: root,
  uploadDir: path.resolve(root, parsed.data.UPLOAD_DIR),
  isProd: parsed.data.NODE_ENV === "production",
  isTest: parsed.data.NODE_ENV === "test",
  corsOrigins: parsed.data.CORS_ORIGINS.split(",").map((s) => s.trim()).filter(Boolean),
});
