import pg from "pg";

export interface TenantDatabase {
  connectionString: string;
  organizationId: string;
}

export async function forTenant<T>(
  context: TenantDatabase,
  access: "read" | "write",
  run: (client: pg.Client, orgId: string) => Promise<T>
): Promise<T> {
  const client = new pg.Client({
    connectionString: context.connectionString,
    connectionTimeoutMillis: 5000,
    query_timeout: 8000
  });
  client.on("error", () => console.error("Step 21 lost its sales database connection."));
  try {
    await client.connect();
    await client.query(access === "read" ? "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY" : "BEGIN");
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [context.organizationId]);
    const result = await run(client, context.organizationId);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    // Closing a failed connection also rolls back its unfinished transaction.
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    await client.end();
  }
}

