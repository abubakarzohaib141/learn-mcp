
import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";

interface Migration {
  name: string;
  queries: string[];
}

// Runs once per test file, before Better Auth's own schema check sees the
// ephemeral D1 instance Miniflare creates for this test run. The migrations
// themselves were generated earlier with `npx auth generate` and live in
// drizzle/; this only loads them into the test-only D1, never a persisted
// or production database.
const testEnv = env as typeof env & { TEST_D1_MIGRATIONS: Migration[] };

await applyD1Migrations(env.AUTH_DB, testEnv.TEST_D1_MIGRATIONS);

