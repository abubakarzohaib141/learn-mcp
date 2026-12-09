import { randomBytes } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { withOwner } from "./database.ts";

const targets = [
  "SHARED_DEV", "SHARED_STAGING", "SHARED_PRODUCTION",
  "ENTERPRISE_DEV", "ENTERPRISE_STAGING", "ENTERPRISE_PRODUCTION"
] as const;

async function setPassword(url: string, password: string) {
  await withOwner(url, async client => {
    const { rows: [role] } = await client.query<{ safe: boolean }>(`
      SELECT rolcanlogin AND NOT (rolsuper OR rolbypassrls OR rolcreaterole) AS safe
      FROM pg_roles WHERE rolname = 'stockroom_step21_connector'
    `);
    if (!role?.safe) throw new Error("The dedicated connector role is missing or has unexpected privileges.");
    await client.query("SELECT set_config('app.connector_password', $1, true)", [password]);
    await client.query(`
      DO $$ BEGIN
        EXECUTE format('ALTER ROLE stockroom_step21_connector PASSWORD %L', current_setting('app.connector_password'));
      END $$;
    `);
  });
}

const lines: string[] = [];
for (const target of targets) {
  const url = process.env[`MIGRATION_DATABASE_URL_${target}`];
  if (!url) throw new Error(`Missing MIGRATION_DATABASE_URL_${target}`);
  const password = randomBytes(24).toString("hex");
  await setPassword(url, password);
  lines.push(`MIGRATION_DATABASE_URL_${target}=${JSON.stringify(url)}`);
  lines.push(`STEP21_CONNECTOR_PASSWORD_${target}=${password}`);
}
await writeFile(".env.STEP21-connectors", `${lines.join("\n")}\n`, { flag: "w" });
console.log("Set connector passwords and wrote .env.STEP21-connectors.");

