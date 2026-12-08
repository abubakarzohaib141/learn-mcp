import { readFile } from "node:fs/promises";

const architecture = await readFile("ARCHITECTURE.md", "utf8").catch(() => "");
if (!architecture.trim()) {
  console.error("ARCHITECTURE.md is missing or empty");
  process.exit(1);
}

const forbidden = /(DATABASE_URL|STEP06_CONNECTOR_PASSWORD|MIGRATION_DATABASE_URL)/;
const files = ["src"];
const { glob } = await import("node:fs");
const violations = [];
for (const root of files) {
  const entries = await new Promise((resolve, reject) => glob(`${root}/**/*.ts`, (error, matches) => error ? reject(error) : resolve(matches)));
  for (const file of entries) {
    const text = await readFile(file, "utf8");
    if (forbidden.test(text)) violations.push(file);
  }
}
const indexText = await readFile("src/index.ts", "utf8");
if (/from\s+["']pg["']|import\s+["']pg["']/.test(indexText)) violations.push("src/index.ts (direct pg import)");
if (violations.length) {
  console.error("Architecture violation: database imports crossed the database boundary:");
  console.error(violations.join("\n"));
  process.exit(1);
}
console.log("Architecture check passed.");

