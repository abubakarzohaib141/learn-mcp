
import { describe, it, expect } from "vitest";
import worker from "../src/index";

const executionContext = {
  waitUntil: () => {},
  passThroughOnException: () => {}
} as ExecutionContext;

async function rpc(
  method: string,
  id: number | null,
  params?: Record<string, unknown>
) {
  const body = {
    jsonrpc: "2.0",
    ...(id !== null ? { id } : {}),
    method,
    ...(params ? { params } : {})
  };

  const request = new Request("http://localhost/mcp", {
    method: "POST",
headers: {
  "content-type": "application/json",
  accept: "application/json, text/event-stream",
  host: "localhost"
},
    body: JSON.stringify(body)
  });

  const response = await worker.fetch(
    request,
    {},
    executionContext
  );

  if (id === null) {
    return null;
  }

  const responseText = await response.text();

 expect(
  response.ok,
  `HTTP ${response.status}: ${responseText}`
).toBe(true);

  // Handle either JSON or Server-Sent Events responses.
  try {
    return JSON.parse(responseText);
  } catch {
    const dataLines = responseText
      .split("\n")
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trim());

    const lastData = dataLines.at(-1);

    if (!lastData) {
      throw new Error(`No JSON-RPC response received: ${responseText}`);
    }

    return JSON.parse(lastData);
  }
}

async function callGreet(name: string, id: number) {
  await rpc("initialize", id * 10, {
    protocolVersion: "2025-11-25",
    capabilities: {},
    clientInfo: {
      name: "concurrency-test",
      version: "1.0.0"
    }
  });

  await rpc("notifications/initialized", null);

  const result = await rpc("tools/call", id, {
    name: "greet",
    arguments: { name }
  });

  return result;
}

describe("Step 01 MCP Server", () => {
  it("handles 20 concurrent independent tool calls", async () => {
    const names = Array.from(
      { length: 20 },
      (_, index) => `User-${index + 1}`
    );

    const results = await Promise.all(
      names.map((name, index) =>
        callGreet(name, index + 1)
      )
    );

    expect(results).toHaveLength(20);

    results.forEach((result, index) => {
      expect(result.error).toBeUndefined();

      expect(
        result.result.content[0].text
      ).toBe(
        `Hello, ${names[index]}! Welcome to your first MCP server.`
      );
    });
  });
});
