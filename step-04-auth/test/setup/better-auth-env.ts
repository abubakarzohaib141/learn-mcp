
import { env } from "cloudflare:workers";

// Runs before any test file is imported, so `src/auth.ts`'s module-level
// `betterAuth({...})` call always sees a secret, even though no local
// `.dev.vars` file exists in this environment. Test-only value, never used
// outside the Vitest Workers pool.
const testEnv = env as typeof env & { BETTER_AUTH_SECRET?: string };
testEnv.BETTER_AUTH_SECRET ??= "test-only-better-auth-secret-do-not-use-in-production";
