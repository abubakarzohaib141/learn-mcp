import { dimensions, type Embedder } from "../src/embeddings.ts";

export const companyPolicies = {
  shared: {
    Discounts: "1. A first purchase qualifies for a discount up to 5 percent.\n2. Bulk purchases of 50 units qualify for a volume discount.",
    Returns: "1. Opened items are eligible for returns only when defective.\n2. Unopened items can be returned within 30 days.",
    Credit: "1. Approved credit accounts must pay invoices within 30 days."
  },
  enterprise: {
    Discounts: "1. A first purchase qualifies for a discount up to 12 percent.\n2. Bulk purchases of 100 units qualify for a volume discount.",
    Returns: "1. Opened items are eligible for returns only when defective.\n2. Unopened items can be returned within 45 days.",
    Credit: "1. Approved credit accounts must pay invoices within 45 days."
  }
};

// Deliberately simple and reproducible. The real-model eval measures paraphrase quality.
const concepts = [
  /first purchase|new (?:buyer|customer)/i,
  /bulk|volume|large quantities/i,
  /\bopened items|unsealed/i,
  /unopened|sealed box/i,
  /credit accounts|invoice|pay later/i
];
export const fixtureEmbedder: Embedder = async texts => texts.map(text => {
  const vector = Array<number>(dimensions).fill(0);
  const concept = concepts.findIndex(pattern => pattern.test(text));
  vector[concept < 0 ? concepts.length : concept] = 1;
  return vector;
});

