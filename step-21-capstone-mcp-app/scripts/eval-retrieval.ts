import { readFile } from "node:fs/promises";
import { URL } from "node:url";
import { forTenant } from "../src/database.ts";
import { applyPolicyThreshold, rankPolicyPassages, threshold } from "../src/retrieval.ts";
import { companyPolicies } from "../evals/fixtures.ts";
import { scriptEmbedder, target, tiers, type Tier } from "./retrieval-env.ts";

interface Case {
  company: Tier;
  query: string;
  expected: "abstain" | { document: keyof typeof companyPolicies.shared; line: number };
}

try {
  const cases = JSON.parse(await readFile(new URL("../evals/retrieval.json", import.meta.url), "utf8")) as Case[];
  const [shared, enterprise] = tiers.map(tier => target(tier, "connector"));
  if (shared.organizationId === enterprise.organizationId) throw new Error("Use two distinct company IDs.");
  const databases = { shared, enterprise };
  const embed = scriptEmbedder();
  const vectors = await embed(cases.map(item => item.query));
  let found = 0;
  let abstained = 0;
  for (const [i, item] of cases.entries()) {
    const db = databases[item.company];
    const ranked = await forTenant(db, "read", async (client, orgId) => {
      // Intentionally omit an application tenant filter and verify the connector still sees only its org.
      const { rows } = await client.query<{ org_id: string }>("SELECT DISTINCT org_id FROM sales.policy_passages");
      if (rows.length !== 1 || rows[0].org_id !== orgId) throw new Error("Unexpected policy visibility under RLS.");
      return rankPolicyPassages(client, orgId, vectors[i]);
    });
    const result = applyPolicyThreshold(ranked);
    const scores = ranked.map(({ document, line, similarity }) => `${document}:${line}=${similarity.toFixed(4)}`).join(", ");
    const expected = item.expected;
    if (expected === "abstain") {
      if (result.abstained) abstained++;
      else console.error(`${item.company} case ${i + 1}: expected abstention.`);
      console.log(`${item.company} case ${i + 1} off-topic scores: ${scores || "no candidates"}`);
    } else {
      const expectedContent = companyPolicies[item.company][expected.document].split("\n")[expected.line - 1];
      if (result.passages.some(p => p.document === expected.document && p.line === expected.line && p.content === expectedContent)) found++;
      else console.error(`${item.company} case ${i + 1}: expected ${expected.document}:${expected.line}. Candidates: ${scores || "none"}.`);
    }
  }
  console.log(`Found in top three: ${found}/10. Correct abstentions: ${abstained}/2. Threshold: ${threshold}.`);
  if (found !== 10 || abstained !== 2) process.exitCode = 1;
} catch {
  console.error("Retrieval eval failed. Check both restricted connector URLs, seeded policies, and embedding configuration.");
  process.exitCode = 1;
}

