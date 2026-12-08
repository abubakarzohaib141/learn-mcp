import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { pathToFileURL, URL } from "node:url";
import { withOwner } from "./database.ts";

const directory = new URL("../db/migrations/", import.meta.url);

export async function migrate(connectionString: string | undefined) {
  const files = (await readdir(directory)).filter(file => /^\d{3}_[a-z_]+\.sql$/.test(file)).sort();
  return withOwner(connectionString, async client => {
    await client.query(`
      CREATE SCHEMA IF NOT EXISTS stockroom_migrations;
      CREATE TABLE IF NOT EXISTS stockroom_migrations.applied (
        filename text PRIMARY KEY,
        checksum text NOT NULL,
        applied_at timestamptz NOT NULL DEFAULT now()
      );
    `);
    const { rows } = await client.query<{ filename: string; checksum: string }>(
      "SELECT filename, checksum FROM stockroom_migrations.applied ORDER BY filename"
    );
    const applied = new Map(rows.map(row => [row.filename, row.checksum]));
    if (rows.some((row, index) => row.filename !== files[index])) {
      throw new Error("The migration history is not a prefix of the numbered migration files.");
    }
    for (const [index, filename] of files.entries()) {
      if (Number(filename.slice(0, 3)) !== index + 1) throw new Error("Migration numbers must be consecutive.");
      const sql = (await readFile(new URL(filename, directory), "utf8")).replace(/\r\n/g, "\n");
      const checksum = createHash("sha256").update(sql).digest("hex");
      if (applied.has(filename)) {
        if (applied.get(filename) !== checksum) throw new Error(`Applied migration changed: ${filename}`);
        continue;
      }
      await client.query(sql);
      await client.query("INSERT INTO stockroom_migrations.applied (filename, checksum) VALUES ($1, $2)", [filename, checksum]);
    }
    return files.slice(rows.length);
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const applied = await migrate(process.env.MIGRATION_DATABASE_URL);
    console.log(applied.length ? applied.join("\n") : "No migrations to apply.");
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? String(error.code) : "local";
    console.error(`Migration failed (${code}). Check the owner connection and migration history.`);
    process.exitCode = 1;
  }
}

