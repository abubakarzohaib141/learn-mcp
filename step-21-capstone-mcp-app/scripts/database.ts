import pg from "pg";

export async function withOwner<T>(connectionString: string | undefined, run: (client: pg.Client) => Promise<T>) {
  if (!connectionString) throw new Error("Set the owner connection string before running this command.");
  const client = new pg.Client({ connectionString, connectionTimeoutMillis: 10000 });
  client.on("error", () => console.error("The migration database connection was lost."));
  try {
    await client.connect();
    await client.query("BEGIN");
    // Migrations and seeding share a transaction lock so they cannot overlap.
    await client.query("SELECT pg_advisory_xact_lock(8105)");
    const result = await run(client);
    await client.query("COMMIT");
    return result;
  } finally {
    // PostgreSQL rolls back unfinished transactions when the connection closes.
    await client.end();
  }
}

