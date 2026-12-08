import { describe, expect, it } from "vitest";
import { fixtureEmbedder } from "../evals/fixtures";
import { dimensions, readEmbeddings } from "../src/embeddings";
import { documentInput, embedPassages, searchInput } from "../src/retrieval";

describe("Retrieval inputs", () => {
  it("preserves source line numbers across empty lines", async () => {
    const rules = await embedPassages("1. New buyers get a discount.\r\n\r\n3. Invoices are due within 30 days.", fixtureEmbedder);
    expect(rules.map(rule => rule.line)).toEqual([1, 3]);
    expect(JSON.parse(rules[0].embedding)).toHaveLength(dimensions);
  });

  it("rejects tenant overrides and oversized rules before embedding", async () => {
    expect(searchInput.safeParse({ query: "returns", org_id: "elsewhere" }).success).toBe(false);
    expect(documentInput.safeParse({ document: "Returns", content: "A rule", user_id: "elsewhere" }).success).toBe(false);
    await expect(embedPassages("x".repeat(1001), async () => {
      throw new Error("Embedding should not run");
    })).rejects.toThrow("1,000 characters");
  });

  it("rejects wrong-sized, nonfinite, zero and missing vectors", async () => {
    const valid = await fixtureEmbedder(["invoice"]);
    expect(readEmbeddings({ data: valid }, 1)).toEqual(valid);
    for (const data of [[], [[1]], [Array(dimensions).fill(0)], [Array(dimensions).fill(Infinity)]]) {
      expect(() => readEmbeddings({ data }, 1)).toThrow("invalid");
    }
  });
});

