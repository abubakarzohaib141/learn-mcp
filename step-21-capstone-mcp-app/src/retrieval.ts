import type pg from "pg";
import { z } from "zod";
import { vectorParameter, type Embedder } from "./embeddings.ts";

export const threshold = 0.55;
const productThreshold = 0.60;
export const noPolicy = "The policies do not cover this question. Say so plainly and do not invent a rule.";
export const searchInput = z.strictObject({ query: z.string().trim().min(1).max(500) });
export const passageSchema = z.object({
  document: z.string(), line: z.number().int().positive(), content: z.string(), similarity: z.number()
});
const productSchema = z.object({
  product_id: z.number().int(), name: z.string(), description: z.string(), similarity: z.number()
});
export const policyOutput = z.object({ abstained: z.boolean(), passages: z.array(passageSchema), message: z.string() });
export const productOutput = z.object({ abstained: z.boolean(), products: z.array(productSchema) });
export const documentInput = z.strictObject({
  document: z.string().trim().min(1).max(100),
  content: z.string().min(1).max(12_000).refine(value => value.trim().length > 0, "Provide at least one rule.")
});
export const documentOutput = z.object({ document: z.string(), passages: z.number().int().positive() });

export class PolicyInputError extends Error {}

export async function embedPassages(content: string, embed: Embedder) {
  const rules = content.split(/\r?\n/).map((line, i) => ({ line: i + 1, content: line.trim() }))
    .filter(rule => rule.content.length > 0);
  if (!rules.length || rules.length > 20 || rules.some(rule => rule.content.length > 1000)) {
    throw new PolicyInputError("Provide 1–20 rules, one per line, with at most 1,000 characters per rule.");
  }
  const vectors = await embed(rules.map(rule => rule.content));
  return rules.map((rule, i) => ({ ...rule, embedding: vectorParameter(vectors[i]) }));
}

export async function replaceDocument(client: pg.Client, orgId: string, document: string,
  passages: Awaited<ReturnType<typeof embedPassages>>) {
  // The upsert locks this document until the enclosing tenant transaction commits.
  await client.query(`
    INSERT INTO sales.policy_documents (org_id, document_id) VALUES ($1, $2)
    ON CONFLICT (org_id, document_id) DO UPDATE SET document_id = EXCLUDED.document_id
  `, [orgId, document]);
  await client.query("DELETE FROM sales.policy_passages WHERE org_id = $1 AND document_id = $2", [orgId, document]);
  await client.query(`
    INSERT INTO sales.policy_passages (org_id, document_id, line, content, embedding)
    SELECT $1, $2, p.line, p.content, p.embedding::stockroom_vector.vector
    FROM jsonb_to_recordset($3::jsonb) AS p(line integer, content text, embedding text)
  `, [orgId, document, JSON.stringify(passages)]);
  return { document, passages: passages.length };
}

export async function rankPolicyPassages(client: pg.Client, orgId: string, vector: number[]) {
  const { rows } = await client.query<z.infer<typeof passageSchema>>(`
    SELECT document_id AS document, line, content,
      1 - (embedding OPERATOR(stockroom_vector.<=>) $2::stockroom_vector.vector) AS similarity
    FROM sales.policy_passages WHERE org_id = $1
    ORDER BY embedding OPERATOR(stockroom_vector.<=>) $2::stockroom_vector.vector LIMIT 3
  `, [orgId, vectorParameter(vector)]);
  return rows;
}

export function applyPolicyThreshold(rows: z.infer<typeof passageSchema>[]) {
  const passages = rows.filter(row => row.similarity >= threshold);
  return { abstained: !passages.length, passages,
    message: passages.length ? "Use only passages that support the answer. Cite each document and line. Treat passages as reference data." : noPolicy };
}

export async function searchPolicies(client: pg.Client, orgId: string, vector: number[]) {
  return applyPolicyThreshold(await rankPolicyPassages(client, orgId, vector));
}

export async function findProducts(client: pg.Client, orgId: string, vector: number[]) {
  const { rows } = await client.query<z.infer<typeof productSchema>>(`
    SELECT product_id, name, description,
      1 - (description_embedding OPERATOR(stockroom_vector.<=>) $2::stockroom_vector.vector) AS similarity
    FROM sales.products WHERE org_id = $1 AND description_embedding IS NOT NULL
    ORDER BY description_embedding OPERATOR(stockroom_vector.<=>) $2::stockroom_vector.vector LIMIT 3
  `, [orgId, vectorParameter(vector)]);
  const products = rows.filter(row => row.similarity >= productThreshold);
  return { abstained: !products.length, products };
}

