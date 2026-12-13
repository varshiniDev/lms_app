// Daily maintenance. Hostinger: hPanel -> Advanced -> Cron Jobs, once a day, e.g.
//   cd ~/domains/lms.foundixacademy.com/nodejs && /opt/alt/alt-nodejs22/root/usr/bin/node src/jobs/daily.js
// (use the node path shown in hPanel for your app). Safe to run more than once a day.
import { extendAllBatches } from "../services/sessions.service.js";
import { purgeExpiredTokens } from "../services/auth.service.js";
import { query, closePool } from "../config/db.js";
import { todayLocal } from "../utils/dates.js";
import { logger } from "../config/logger.js";

async function run() {
  const today = todayLocal();
  const sessions = await extendAllBatches(undefined, today);
  const tokens = await purgeExpiredTokens();
  // Batches whose start date has arrived become Active; batches past their end date become Completed.
  const started = await query("UPDATE batches SET status = 'Active' WHERE status = 'Upcoming' AND start_date <= ?", [today]);
  const ended = await query("UPDATE batches SET status = 'Completed' WHERE status = 'Active' AND end_date IS NOT NULL AND end_date < ?", [today]);
  logger.info({ today, sessions, tokens, batchesStarted: started.affectedRows, batchesCompleted: ended.affectedRows }, "Daily job finished");
}

run()
  .catch((err) => { logger.error({ err }, "Daily job failed"); process.exitCode = 1; })
  .finally(() => closePool());
