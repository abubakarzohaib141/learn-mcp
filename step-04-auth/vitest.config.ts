
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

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
            TEST_D1_MIGRATIONS: migrations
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
