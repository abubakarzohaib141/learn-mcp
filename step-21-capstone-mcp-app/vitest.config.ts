
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

const testDatabase = process.env.TEST_DATABASE_URL;
const enterpriseDatabase = process.env.TEST_ENTERPRISE_DATABASE_URL;
for (const database of [testDatabase, enterpriseDatabase]) {
  if (!database) continue;
  const url = new URL(database);
  if (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) ||
      !/^\/step21_test_[a-z0-9_]+$/.test(url.pathname)) {
    throw new Error("Use a disposable local Step 21 database for Worker integration tests.");
  }
}
if (enterpriseDatabase && (!testDatabase || new URL(enterpriseDatabase).host === new URL(testDatabase).host)) {
  throw new Error("Routing integration tests need two separate local Postgres instances.");
}

// Routing and OAuth tests do not query sales unless a disposable database is supplied.
process.env.CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE =
  testDatabase ?? "postgresql://unused:test@127.0.0.1:1/unused";
process.env.CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE_ENTERPRISE =
  enterpriseDatabase ?? "postgresql://unused:test@127.0.0.1:1/unused";

export default defineConfig({
  plugins: [
    cloudflareTest(async () => {
      const migrations = await readD1Migrations("./drizzle");

      return {
        remoteBindings: false,
        wrangler: {
          configPath: "./wrangler.jsonc"
        },
        miniflare: {
          bindings: {
            BETTER_AUTH_URL: "http://localhost:8787",
            CONFIRMATION_SECRET: "local-test-confirmations-only-not-a-real-secret",
            TEST_D1_MIGRATIONS: migrations,
            ...(testDatabase ? { TEST_SALES_POSTGRES: true } : {}),
            ...(enterpriseDatabase ? { TEST_TENANT_ROUTING: true } : {})
          }
        }
      };
    })
  ],
  test: {
    include: ["test/**/*.test.ts"],
    setupFiles: [
      "./test/setup/better-auth-env.ts",
      "./test/setup/apply-migrations.ts"
    ]
  }
});

