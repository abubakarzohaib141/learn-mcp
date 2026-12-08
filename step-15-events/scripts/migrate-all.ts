import { pathToFileURL } from "node:url";
import { migrate } from "./migrate.ts";

export async function migrateAll(shared: string | undefined, enterprise: string | undefined) {
  if (!shared || !enterprise) throw new Error("Set both Step 15 migration-owner URLs.");
  const destination = (value: string) => {
    const url = URL.parse(value);
    if (!url || !["postgres:", "postgresql:"].includes(url.protocol) || !url.hostname || url.pathname.length < 2) {
      throw new Error("Expected a PostgreSQL URL with an explicit database name.");
    }
    return `${url.hostname.replace("-pooler.", ".")}:${url.port || "5432"}${decodeURIComponent(url.pathname)}`;
  };
  if (destination(shared) === destination(enterprise)) {
    throw new Error("Shared and enterprise migrations require different databases.");
  }
  const results: Record<string, string[]> = {};
  for (const [label, url] of [["shared", shared], ["enterprise", enterprise]] as const) {
    try {
      results[label] = await migrate(url);
    } catch (error) {
      const code = error && typeof error === "object" && "code" in error ? String(error.code) : "local";
      throw new Error(`Migration failed for the ${label} database (${code}). Fix that target and rerun.`);
    }
  }
  return results;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const results = await migrateAll(
      process.env.MIGRATION_DATABASE_URL_SHARED, process.env.MIGRATION_DATABASE_URL_ENTERPRISE
    );
    for (const [tier, files] of Object.entries(results)) {
      console.log(`${tier}: ${files.length ? files.join(", ") : "No migrations to apply."}`);
    }
  } catch (error) {
    // Validation and target errors above contain labels and codes only.
    console.error(error instanceof Error ? error.message : "Step 15 migration failed.");
    process.exitCode = 1;
  }
}
