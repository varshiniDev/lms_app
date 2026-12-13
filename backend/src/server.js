import { env } from "./config/env.js";
import { logger } from "./config/logger.js";
import { pool, closePool } from "./config/db.js";
import { createApp } from "./app.js";

const app = createApp();

// Hostinger provides PORT; locally it comes from .env (default 8002).
const server = app.listen(env.PORT, async () => {
  logger.info(`Foundix LMS API listening on port ${env.PORT} (${env.NODE_ENV})`);
  try {
    await pool.query("SELECT 1");
    logger.info(`Database connected: ${env.DB_NAME}@${env.DB_HOST}`);
  } catch (err) {
    logger.error({ err: err.message }, "Database connection failed - check DB_* settings in .env");
  }
});

// Requests are cut by Hostinger after 120 s; finish well before that.
server.requestTimeout = 110_000;
server.headersTimeout = 65_000;

function shutdown(signal) {
  logger.info(`${signal} received, shutting down`);
  server.close(async () => {
    await closePool().catch(() => {});
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("unhandledRejection", (err) => logger.error({ err }, "Unhandled promise rejection"));
