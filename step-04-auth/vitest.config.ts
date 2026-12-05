
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    cloudflareTest(async () => {
      // Read once in Node, at config-resolution time, and pass to the test
      // Worker as a binding: applyD1Migrations() (test/setup/apply-migrations.ts)
      // needs the actual migration data inside the Workers runtime, where
      // reading the filesystem isn't available.
      const migrations = await readD1Migrations("./drizzle");

      return {
        wrangler: {
          configPath: "./wrangler.jsonc"
        },
        miniflare: {
          bindings: {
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
