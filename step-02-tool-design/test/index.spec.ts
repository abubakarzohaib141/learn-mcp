import { describe, it, expect, beforeEach } from "vitest";
import { env } from "cloudflare:test";
import worker from "../src/index";

const executionContext = {
  waitUntil: () => {},
  passThroughOnException: () => {}
} as ExecutionContext;

type RpcResponse = {
  result?: {
    content?: Array<{ type: string; text?: string }>;
    structuredContent?: Record<string, unknown>;
    isError?: boolean;
  };
  error?: {
    code: number;
    message: string;
  };
};

type Note = {
  id: string;
  title: string;
  content: string;
  category: string;
  createdAt: string;
};

async function rpc(
  method: string,
  id: number | null,
  params?: Record<string, unknown>
): Promise<RpcResponse | null> {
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
    env,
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

  try {
    return JSON.parse(responseText) as RpcResponse;
  } catch {
    const dataLines = responseText
      .split("\n")
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trim());

    const lastData = dataLines.at(-1);

    if (!lastData) {
      throw new Error(
        `No JSON-RPC response received: ${responseText}`
      );
    }

    return JSON.parse(lastData) as RpcResponse;
  }
}

async function callTool(
  name: string,
  args: Record<string, unknown>,
  id: number
): Promise<RpcResponse> {
  await rpc("initialize", id * 10, {
    protocolVersion: "2025-11-25",
    capabilities: {},
    clientInfo: {
      name: "step-02-test",
      version: "1.0.0"
    }
  });

  await rpc("notifications/initialized", null);

  const result = await rpc("tools/call", id, {
    name,
    arguments: args
  });

  if (!result) {
    throw new Error("No tool response received.");
  }

  return result;
}

function getStructuredOutput<T>(response: RpcResponse): T {
  const structured = response.result?.structuredContent;

  if (structured) {
    return structured as T;
  }

  const text = response.result?.content?.find(
    (item) => item.type === "text"
  )?.text;

  if (!text) {
    throw new Error("Tool returned no structured or text output.");
  }

  return JSON.parse(text) as T;
}

describe("Step 02 Stockroom MCP Server", () => {
  beforeEach(async () => {
    let cursor: string | undefined;

    do {
      const page = await env.NOTES.list({
        prefix: "note:",
        limit: 1000,
        ...(cursor ? { cursor } : {})
      });

      await Promise.all(
        page.keys.map((key) => env.NOTES.delete(key.name))
      );

      cursor = page.list_complete ? undefined : page.cursor;
    } while (cursor);
  });

  it("registers all four Stockroom tools", async () => {
    const response = await rpc("initialize", 1, {
      protocolVersion: "2025-11-25",
      capabilities: {},
      clientInfo: {
        name: "step-02-test",
        version: "1.0.0"
      }
    });

    expect(response?.error).toBeUndefined();

    await rpc("notifications/initialized", null);

    const result = await rpc("tools/list", 2);

    const tools = (
      result?.result as unknown as {
        tools: Array<{ name: string }>;
      }
    ).tools;

    expect(tools.map((tool) => tool.name)).toEqual(
      expect.arrayContaining([
        "list_notes",
        "get_note",
        "create_note",
        "delete_note"
      ])
    );
  });

  it("creates, lists, retrieves, and deletes a note", async () => {
    // CREATE
    const createResponse = await callTool(
      "create_note",
      {
        title: "Automated Test Note",
        content: "Testing Stockroom note persistence.",
        category: "sales"
      },
      3
    );

    expect(createResponse.error).toBeUndefined();
    expect(createResponse.result?.isError).not.toBe(true);

    const created = getStructuredOutput<{
      note: Note;
      message: string;
    }>(createResponse);

    expect(created.note.title).toBe("Automated Test Note");
    expect(created.note.category).toBe("sales");
    expect(created.note.id).toBeTruthy();
    expect(created.message).toContain("successfully");

    const noteId = created.note.id;

    // LIST
    const listResponse = await callTool(
      "list_notes",
      { category: "sales", limit: 50 },
      4
    );

    const listed = getStructuredOutput<{
      notes: Note[];
      count: number;
    }>(listResponse);

    expect(listed.count).toBe(1);
    expect(listed.notes[0].id).toBe(noteId);

    // GET
    const getResponse = await callTool(
      "get_note",
      { id: noteId },
      5
    );

    const retrieved = getStructuredOutput<{ note: Note }>(
      getResponse
    );

    expect(retrieved.note.id).toBe(noteId);
    expect(retrieved.note.title).toBe("Automated Test Note");

    // DELETE
    const deleteResponse = await callTool(
      "delete_note",
      { id: noteId },
      6
    );

    const deleted = getStructuredOutput<{
      id: string;
      deleted: boolean;
      message: string;
    }>(deleteResponse);

    expect(deleted.id).toBe(noteId);
    expect(deleted.deleted).toBe(true);

    // VERIFY DELETION
    const missingResponse = await callTool(
      "get_note",
      { id: noteId },
      7
    );

    expect(missingResponse.result?.isError).toBe(true);

    const errorText =
      missingResponse.result?.content?.[0]?.text ?? "";

    expect(errorText).toContain("No note was found");
  });

  it("returns a helpful error when a note does not exist", async () => {
    const response = await callTool(
      "get_note",
      { id: "2ae3c509-a2e2-4e14-b248-d8cb587d465b" },
      8
    );

    expect(response.result?.isError).toBe(true);

    expect(
      response.result?.content?.[0]?.text
    ).toContain("No note was found");
  });

  it("rejects an invalid UUID", async () => {
    const response = await callTool(
      "get_note",
      { id: "not-a-valid-uuid" },
      9
    );

    const validationMessage =
      response.error?.message ??
      response.result?.content?.[0]?.text ??
      "";

    expect(validationMessage.toLowerCase()).toContain(
      "invalid uuid"
    );
  });
});