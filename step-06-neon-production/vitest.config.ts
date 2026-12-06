
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

const testDatabase = process.env.TEST_DATABASE_URL;
if (testDatabase) {
  const url = new URL(testDatabase);
  if (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) ||
      !/^\/step06_test_[a-z0-9_]+$/.test(url.pathname)) {
    throw new Error("Use a disposable local Step 06 database for Worker integration tests.");
  }
}

// Routing and OAuth tests do not query sales unless a disposable database is supplied.
process.env.CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE =
  testDatabase ?? "postgresql://unused:test@127.0.0.1:1/unused";

export default defineConfig({
  plugins: [
    cloudflareTest(async () => {
      const migrations = await readD1Migrations("./drizzle");

      return {
        wrangler: {
          configPath: "./wrangler.jsonc"
        },
        miniflare: {
          bindings: {
            BETTER_AUTH_URL: "http://localhost:8787",
            TEST_D1_MIGRATIONS: migrations,
            ...(testDatabase ? { TEST_SALES_POSTGRES: true } : {})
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
