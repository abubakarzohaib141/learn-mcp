import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

type Case = { id: string; prompt: string; expectedTool: string; expectedArguments: Record<string, unknown> };

const cases = JSON.parse(await readFile(join(dirname(fileURLToPath(import.meta.url)), "..", "evals", "prompts.json"), "utf8")) as Case[];
const apiKey = process.env.ANTHROPIC_API_KEY;
const mcpUrl = process.env.MCP_URL;
if (!apiKey || !mcpUrl) {
  console.error("Set ANTHROPIC_API_KEY and MCP_URL before running evals.");
  process.exitCode = 2;
} else {
  const toolsResponse = await fetch(mcpUrl, {
    method: "POST",
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
    headers: {
      "content-type": "application/json",
      ...(process.env.MCP_BEARER_TOKEN ? { Authorization: `Bearer ${process.env.MCP_BEARER_TOKEN}` } : {})
    }
  });
  if (!toolsResponse.ok) throw new Error(`MCP tools/list failed: ${toolsResponse.status}`);
  const rpc = await toolsResponse.json() as { result?: { tools?: Array<{ name: string; description?: string; inputSchema?: unknown }> } };
  const tools = (rpc.result?.tools ?? []).map(tool => ({ name: tool.name, description: tool.description ?? "", input_schema: tool.inputSchema ?? { type: "object" } }));
  let passed = 0;
  for (const item of cases) {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: process.env.ANTHROPIC_MODEL ?? "claude-3-5-haiku-latest", max_tokens: 128, tools, messages: [{ role: "user", content: item.prompt }] })
    });
    if (!response.ok) throw new Error(`Anthropic request failed: ${response.status}`);
    const result = await response.json() as { content?: Array<{ type: string; name?: string; input?: Record<string, unknown> }> };
    const choice = result.content?.find(part => part.type === "tool_use");
    const ok = choice?.name === item.expectedTool;
    if (ok) passed += 1;
    console.log(JSON.stringify({ id: item.id, expectedTool: item.expectedTool, selectedTool: choice?.name ?? null, passed: ok }));
  }
  console.log(JSON.stringify({ total: cases.length, passed, failed: cases.length - passed }));
  if (passed !== cases.length) process.exitCode = 1;
}

