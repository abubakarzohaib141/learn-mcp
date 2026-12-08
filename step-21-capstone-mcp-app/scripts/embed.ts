import { companyPolicies } from "../evals/fixtures.ts";
import { forTenant } from "../src/database.ts";
import { vectorParameter } from "../src/embeddings.ts";
import { embedPassages, replaceDocument } from "../src/retrieval.ts";
import { scriptEmbedder, target, tiers } from "./retrieval-env.ts";

try {
  const targets = tiers.map(tier => target(tier, "owner"));
  if (targets[0].organizationId === targets[1].organizationId) throw new Error("Use two distinct company IDs.");
  const embed = scriptEmbedder();
  for (const [index, tier] of tiers.entries()) {
    const db = targets[index];
    for (const [document, content] of Object.entries(companyPolicies[tier])) {
      const passages = await embedPassages(content, embed);
      await forTenant(db, "write", (client, orgId) => replaceDocument(client, orgId, document, passages));
    }
    const products = await forTenant(db, "read", async (client, orgId) => (await client.query<{
      product_id: number; name: string; description: string;
    }>(`
      SELECT product_id, name, description FROM sales.products
      WHERE org_id = $1 AND description_embedding IS NULL ORDER BY product_id
    `, [orgId])).rows);
    for (let start = 0; start < products.length; start += 20) {
      const batch = products.slice(start, start + 20);
      const vectors = await embed(batch.map(product => product.description || product.name));
      await forTenant(db, "write", async (client, orgId) => {
        for (const [i, product] of batch.entries()) {
          await client.query(`
            UPDATE sales.products SET description_embedding = $3::stockroom_vector.vector
            WHERE org_id = $1 AND product_id = $2 AND name = $4 AND description = $5
          `, [orgId, product.product_id, vectorParameter(vectors[i]), product.name, product.description]);
        }
      });
    }
    console.log(`${tier}: loaded 3 policy documents and processed ${products.length} product descriptions.`);
  }
} catch {
  console.error("Embedding failed. Check the Step 21 company IDs, database migrations, and Workers AI configuration.");
  process.exitCode = 1;
}

