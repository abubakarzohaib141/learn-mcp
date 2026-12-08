import { pathToFileURL } from "node:url";
import { migrate } from "./migrate.ts";

export async function migrateAll(targets: Record<string, string | undefined>) {
  const required = ["shared_dev", "shared_staging", "shared_production", "enterprise_dev", "enterprise_staging", "enterprise_production"];
  if (required.some(label => !targets[label])) throw new Error("Set all six Step 21 migration-owner URLs.");
  const destination = (value: string) => {
    const url = URL.parse(value);
    if (!url || !["postgres:", "postgresql:"].includes(url.protocol) || !url.hostname || url.pathname.length < 2) {
      throw new Error("Expected a PostgreSQL URL with an explicit database name.");
    }
    return `${url.hostname.replace("-pooler.", ".")}:${url.port || "5432"}${decodeURIComponent(url.pathname)}`;
  };
  const destinations = new Set(required.map(label => destination(targets[label]!)));
  if (destinations.size !== required.length) throw new Error("Each Step 21 environment and tier requires a different database.");
  const results: Record<string, string[]> = {};
  for (const label of required) {
    const url = targets[label]!;
    try {
      results[label] = await migrate(url);
    } catch (error) {
      const code = error && typeof error === "object" && "code" in error ? String(error.code) : "local";
      throw new Error(`Migration failed for ${label} (${code}). Fix that target and rerun.`);
    }
  }
  return results;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const results = await migrateAll({
      shared_dev: process.env.MIGRATION_DATABASE_URL_SHARED_DEV,
      shared_staging: process.env.MIGRATION_DATABASE_URL_SHARED_STAGING,
      shared_production: process.env.MIGRATION_DATABASE_URL_SHARED_PRODUCTION,
      enterprise_dev: process.env.MIGRATION_DATABASE_URL_ENTERPRISE_DEV,
      enterprise_staging: process.env.MIGRATION_DATABASE_URL_ENTERPRISE_STAGING,
      enterprise_production: process.env.MIGRATION_DATABASE_URL_ENTERPRISE_PRODUCTION
    });
    for (const [label, files] of Object.entries(results)) {
      console.log(`${label}: ${files.length ? files.join(", ") : "No migrations to apply."}`);
    }
  } catch (error) {
    // Validation and target errors above contain labels and codes only.
    console.error(error instanceof Error ? error.message : "Step 21 migration failed.");
    process.exitCode = 1;
  }
}

