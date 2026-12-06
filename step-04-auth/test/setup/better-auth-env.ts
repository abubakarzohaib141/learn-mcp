
import { env } from "cloudflare:workers";

// Test-only configuration. Never used by the deployed Worker.
const testEnv = env as typeof env & {
  BETTER_AUTH_SECRET?: string;
  BETTER_AUTH_URL?: string;
};

testEnv.BETTER_AUTH_SECRET ??=
  "test-only-better-auth-secret-do-not-use-in-production";

testEnv.BETTER_AUTH_URL = "http://localhost:8787";
