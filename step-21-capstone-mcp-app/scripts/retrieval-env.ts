import { embeddingModel, readEmbeddings, type Embedder } from "../src/embeddings.ts";
import { fixtureEmbedder } from "../evals/fixtures.ts";

export const tiers = ["shared", "enterprise"] as const;
export type Tier = typeof tiers[number];
export const fixtureMode = process.env.EMBEDDING_MODE === "test";

export function target(tier: Tier, access: "owner" | "connector") {
  const label = tier.toUpperCase();
  const connectionString = process.env[`${access === "owner" ? "MIGRATION" : "RETRIEVAL"}_DATABASE_URL_${label}`];
  const orgId = process.env[`RETRIEVAL_ORG_${label}`];
  if (!connectionString || !orgId) throw new Error("Set database URLs and company IDs for both retrieval targets.");
  if (fixtureMode) {
    const url = new URL(connectionString);
    if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) ||
      !/^\/step21_test_[a-z0-9_]+$/.test(url.pathname)) {
      throw new Error("Use a disposable local Step 21 database with fixture embeddings.");
    }
  }
  return { connectionString, organizationId: orgId };
}

export function scriptEmbedder(): Embedder {
  if (fixtureMode) return fixtureEmbedder;
  const account = process.env.WORKERS_AI_ACCOUNT_ID;
  const token = process.env.WORKERS_AI_API_TOKEN;
  if (!account || !/^[a-f0-9]{32}$/i.test(account) || !token) {
    throw new Error("Set WORKERS_AI_ACCOUNT_ID and WORKERS_AI_API_TOKEN in an ignored environment file.");
  }
  return async texts => {
    const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${embeddingModel}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ text: texts }),
      signal: AbortSignal.timeout(30_000)
    });
    if (!response.ok) throw new Error(`Workers AI returned HTTP ${response.status}.`);
    const { result } = await response.json() as { result: unknown };
    return readEmbeddings(result, texts.length);
  };
}

