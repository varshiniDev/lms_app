// Rebuilds the TEST database (foundix_lms_test from .env.test) from scratch before the test run.
export default async function setup() {
  process.env.NODE_ENV = "test";
  const { env } = await import("../src/config/env.js");
  if (!env.DB_NAME.endsWith("_test")) throw new Error(`Refusing to reset "${env.DB_NAME}": test database names must end with _test`);
  const mysql = (await import("mysql2/promise")).default;
  const conn = await mysql.createConnection({ host: env.DB_HOST, port: env.DB_PORT, user: env.DB_USER, password: env.DB_PASSWORD, database: env.DB_NAME });
  const [tables] = await conn.query("SELECT table_name AS t FROM information_schema.tables WHERE table_schema = ?", [env.DB_NAME]);
  await conn.query("SET FOREIGN_KEY_CHECKS = 0");
  for (const { t } of tables) await conn.query(`DROP TABLE \`${t}\``);
  await conn.query("SET FOREIGN_KEY_CHECKS = 1");
  await conn.end();

  const { migrateUp } = await import("../src/database/migrate.js");
  await migrateUp({ log: () => {} });
  const { bootstrap } = await import("../src/database/bootstrap.js");
  await bootstrap({ log: () => {} });
  const { closePool } = await import("../src/config/db.js");
  await closePool();
}
