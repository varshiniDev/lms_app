// Browser (Playwright) test backend: rebuilds the TEST database, loads the course catalogue, then serves
// the API on PORT (default 8003). Never touches the development database (name must end in _test).
// The reset and the seed run as separate processes (they close their own database pool when done).
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

process.env.NODE_ENV = "test";
process.env.PORT = process.env.PORT || "8003";
process.env.LOG_LEVEL = process.env.LOG_LEVEL || "warn";
const here = path.dirname(fileURLToPath(import.meta.url));
const run = (args) => execFileSync(process.execPath, args, { env: process.env, stdio: "inherit" });

run(["--input-type=module", "-e", `const m = await import(${JSON.stringify(pathToFileURL(path.join(here, "globalSetup.js")).href)}); await m.default();`]);
run([path.join(here, "../src/database/seed-course.js")]);
await import("../src/server.js");
