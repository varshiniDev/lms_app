import { env } from "./config/env.js";
import { logger } from "./config/logger.js";
import { pool, closePool } from "./config/db.js";
import { createApp } from "./app.js";

import { runDaily } from "./jobs/daily.js";
import { todayLocal } from "./utils/dates.js";

// Optional first-start setup for hosting without a terminal (AUTO_MIGRATE / AUTO_SEED_COURSES in the environment).
async function setupDatabase() {
  if (env.AUTO_MIGRATE) {
    const { migrateUp } = await import("./database/migrate.js");
    const { bootstrap } = await import("./database/bootstrap.js");
    await migrateUp({ log: (m) => logger.info(m) });
    await bootstrap({ log: (m) => logger.info(m) });
  }
  if (env.AUTO_SEED_COURSES) {
    const [{ n }] = await pool.query("SELECT COUNT(*) AS n FROM courses").then(([r]) => r);
    if (Number(n) === 0) {
      const { seedCourses } = await import("./database/seed-course.js");
      await seedCourses({ log: (m) => logger.info(m) });
    }
  }
}

// Daily maintenance inside the app (no cron needed): runs at start-up and then once per new day.
let lastDaily = null;
async function dailyTick() {
  const today = todayLocal();
  if (lastDaily === today) return;
  try { await runDaily(); lastDaily = today; } catch (err) { logger.error({ err }, "Daily maintenance failed"); }
}

const app = createApp();

// Hostinger provides PORT; locally it comes from .env (default 8002).
const server = app.listen(env.PORT, async () => {
  logger.info(`Foundix LMS API listening on port ${env.PORT} (${env.NODE_ENV})`);
  try {
    await pool.query("SELECT 1");
    logger.info(`Database connected: ${env.DB_NAME}@${env.DB_HOST}`);
    await setupDatabase();
    if (!env.isTest) {
      await dailyTick();
      setInterval(dailyTick, 60 * 60 * 1000).unref();
    }
  } catch (err) {
    logger.error({ err: err.message }, "Database setup failed - check the DB_* settings");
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
