
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    cloudflareTest(async () => {
      const migrations = await readD1Migrations("./drizzle");
      const testDatabase = process.env.TEST_DATABASE_URL;
      if (testDatabase) {
        const url = new URL(testDatabase);
        if (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) ||
            !/^\/step05_test_[a-z0-9_]+$/.test(url.pathname)) {
          throw new Error("Use a disposable local Step 05 database for Worker integration tests.");
        }
      }

      return {
        wrangler: {
          configPath: "./wrangler.jsonc"
        },
        miniflare: {
          bindings: {
            BETTER_AUTH_URL: "http://localhost:8787",
            TEST_D1_MIGRATIONS: migrations,
            ...(testDatabase ? { DATABASE_URL: testDatabase, TEST_SALES_POSTGRES: true } : {})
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
