// Daily maintenance: fills the next 30 days of class days, removes expired sign-ins, and moves batches to
// Active / Completed by their dates. Safe to run any number of times a day.
// It runs automatically inside the server once a day (see server.js); `npm run job:daily` runs it by hand.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { extendAllBatches } from "../services/sessions.service.js";
import { purgeExpiredTokens } from "../services/auth.service.js";
import { query, closePool } from "../config/db.js";
import { todayLocal } from "../utils/dates.js";
import { logger } from "../config/logger.js";

export async function runDaily() {
  const today = todayLocal();
  const started = await query("UPDATE batches SET status = 'Active' WHERE status = 'Upcoming' AND start_date <= ?", [today]);
  const ended = await query("UPDATE batches SET status = 'Completed' WHERE status = 'Active' AND end_date IS NOT NULL AND end_date < ?", [today]);
  const sessions = await extendAllBatches(undefined, today);
  const tokens = await purgeExpiredTokens();
  const result = { today, sessions, tokens, batchesStarted: started.affectedRows, batchesCompleted: ended.affectedRows };
  logger.info(result, "Daily job finished");
  return result;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  runDaily()
    .catch((err) => { logger.error({ err }, "Daily job failed"); process.exitCode = 1; })
    .finally(() => closePool());
}
