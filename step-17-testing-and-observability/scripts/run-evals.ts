import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

type EvalCase = {
  id: string;
  prompt: string;
  expectedTool: string;
  expectedArguments: Record<string, unknown>;
  sideEffect?: boolean;
};
type ContentBlock = { type: string; name?: string; input?: Record<string, unknown>; is_error?: boolean };

const cases = JSON.parse(await readFile(join(dirname(fileURLToPath(import.meta.url)), "..", "evals", "prompts.json"), "utf8")) as EvalCase[];
const apiKey = process.env.ANTHROPIC_API_KEY;
const mcpUrl = process.env.MCP_URL;
const bearerToken = process.env.MCP_BEARER_TOKEN;
const allowSideEffects = process.env.ALLOW_MUTATING_EVALS === "1";
const model = process.env.ANTHROPIC_MODEL ?? "claude-haiku-4-5-20251001";

function argumentsMatch(expected: Record<string, unknown>, actual: Record<string, unknown> | undefined) {
  if (!actual) return Object.keys(expected).length === 0;
  return Object.entries(expected).every(([key, value]) => {
    if (typeof value === "string" && (value.startsWith("<") || value === "TASK_HANDLE" || value === "IMPORT_ID")) return true;
    return JSON.stringify(actual[key]) === JSON.stringify(value);
  });
}

if (!apiKey || !mcpUrl) {
  console.error("Set ANTHROPIC_API_KEY and MCP_URL before running evals.");
  process.exitCode = 2;
} else if (!mcpUrl.startsWith("https://")) {
  console.error("MCP_URL must be the deployed HTTPS /mcp endpoint.");
  process.exitCode = 2;
} else {
  let passed = 0;
  let failed = 0;
  let skipped = 0;
  for (const item of cases) {
    if (item.sideEffect && !allowSideEffects) {
      skipped += 1;
      console.log(JSON.stringify({ id: item.id, skipped: true, reason: "Set ALLOW_MUTATING_EVALS=1 only when you intend to run this write-capable prompt." }));
      continue;
    }
    const mcpName = "stockroom";
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "anthropic-beta": "mcp-client-2026-09-15"
      },
      body: JSON.stringify({
        model,
        max_tokens: 512,
        mcp_servers: [{ type: "url", url: mcpUrl, name: mcpName, ...(bearerToken ? { authorization_token: bearerToken } : {}) }],
        tools: [{ type: "mcp_toolset", mcp_server_name: mcpName }],
        messages: [{ role: "user", content: item.prompt }]
      })
    });
    if (!response.ok) throw new Error(`Anthropic MCP connector request failed for ${item.id}: ${response.status} ${await response.text()}`);
    const result = await response.json() as { content?: ContentBlock[] };
    const call = result.content?.find(part => part.type === "mcp_tool_use");
    const toolResult = result.content?.find(part => part.type === "mcp_tool_result");
    const toolOk = call?.name === item.expectedTool;
    const argsOk = toolOk && argumentsMatch(item.expectedArguments, call?.input);
    const ok = Boolean(argsOk && toolResult && !toolResult.is_error);
    if (ok) passed += 1;
    else failed += 1;
    console.log(JSON.stringify({ id: item.id, expectedTool: item.expectedTool, selectedTool: call?.name ?? null, argumentsMatch: Boolean(argsOk), toolResultError: toolResult?.is_error ?? null, passed: ok }));
  }
  console.log(JSON.stringify({ total: cases.length, passed, failed, skipped }));
  if (failed > 0) process.exitCode = 1;
}
