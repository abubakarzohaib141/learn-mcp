export const embeddingModel = "@cf/baai/bge-m3";
export const dimensions = 1024;
export type Embedder = (texts: string[]) => Promise<number[][]>;

export function readEmbeddings(result: unknown, expected: number): number[][] {
  const data = (result as { data?: unknown } | null)?.data;
  if (!Array.isArray(data) || data.length !== expected || !data.every(vector =>
    Array.isArray(vector) && vector.length === dimensions &&
    vector.every(value => typeof value === "number" && Number.isFinite(value)) &&
    vector.some(value => value !== 0)
  )) throw new Error("Workers AI returned invalid 1,024-dimensional embeddings.");
  return data;
}

export function workerEmbedder(ai: Ai): Embedder {
  return async texts => readEmbeddings(await ai.run(embeddingModel, { text: texts }), texts.length);
}

export function vectorParameter(vector: number[]) {
  return JSON.stringify(vector);
}

