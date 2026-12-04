import { describe, it, expect, beforeEach, vi, afterEach } from "vitest";
import { env } from "cloudflare:test";
import { handler } from "../src/index";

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

  const response = await handler(request, env, executionContext);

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
      name: "step-03-test",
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

describe("Step 03 Stockroom MCP Server", () => {
  let resourcesChangedSpy: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    // Clear KV
    let cursor: string | undefined;
    do {
      const page = await env.NOTES.list({
        prefix: "note:",
        limit: 1000,
        ...(cursor ? { cursor } : {})
      });
      await Promise.all(page.keys.map((key) => env.NOTES.delete(key.name)));
      cursor = page.list_complete ? undefined : page.cursor;
    } while (cursor);

    // Spy on the module-scope notifier
    resourcesChangedSpy = vi.spyOn(handler.notify, "resourcesChanged");
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("registers all four Stockroom tools", async () => {
    const response = await rpc("initialize", 1, {
      protocolVersion: "2025-11-25",
      capabilities: {},
      clientInfo: {
        name: "step-03-test",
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

    // Verify notification was published
    expect(resourcesChangedSpy).toHaveBeenCalledTimes(1);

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

    const retrieved = getStructuredOutput<{ note: Note }>(getResponse);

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

    // Verify notification was published on delete
    expect(resourcesChangedSpy).toHaveBeenCalledTimes(2);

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

  // RESOURCE TESTS
  describe("Resources", () => {
    it("lists resources via resources/list", async () => {
      // Create a note first
      const createResponse = await callTool(
        "create_note",
        {
          title: "Resource Test Note",
          content: "Content for resource listing",
          category: "general"
        },
        10
      );
      const created = getStructuredOutput<{ note: Note; message: string }>(
        createResponse
      );
      const noteId = created.note.id;

      await rpc("initialize", 11, {
        protocolVersion: "2025-11-25",
        capabilities: {},
        clientInfo: { name: "step-03-test", version: "1.0.0" }
      });
      await rpc("notifications/initialized", null);

      const result = await rpc("resources/list", 12);

      const resources = (
        result?.result as unknown as {
          resources: Array<{ uri: string; name: string; title?: string }>;
        }
      ).resources;

      expect(resources.length).toBeGreaterThanOrEqual(1);
      const ourResource = resources.find((r) => r.uri === `note://${noteId}`);
      expect(ourResource).toBeDefined();
      expect(ourResource?.name).toBe("Resource Test Note");
      expect(ourResource?.mimeType).toBe("text/plain");
    });

    it("reads a resource via resources/read", async () => {
      // Create a note first
      const createResponse = await callTool(
        "create_note",
        {
          title: "Read Test Note",
          content: "This is the note content for reading.",
          category: "meeting"
        },
        13
      );
      const created = getStructuredOutput<{ note: Note; message: string }>(
        createResponse
      );
      const noteId = created.note.id;

      await rpc("initialize", 14, {
        protocolVersion: "2025-11-25",
        capabilities: {},
        clientInfo: { name: "step-03-test", version: "1.0.0" }
      });
      await rpc("notifications/initialized", null);

      const result = await rpc("resources/read", 15, {
        uri: `note://${noteId}`
      });

      const contents = (
        result?.result as unknown as {
          contents: Array<{ uri: string; text: string }>;
        }
      ).contents;

      expect(contents.length).toBe(1);
      expect(contents[0].uri).toBe(`note://${noteId}`);
      expect(contents[0].text).toBe("This is the note content for reading.");
    });

    it("returns an error for non-existent resource", async () => {
      await rpc("initialize", 16, {
        protocolVersion: "2025-11-25",
        capabilities: {},
        clientInfo: { name: "step-03-test", version: "1.0.0" }
      });
      await rpc("notifications/initialized", null);

      const result = await rpc("resources/read", 17, {
        uri: "note://00000000-0000-0000-0000-000000000000"
      });

      expect(result?.error).toBeDefined();
    });
  });

  // PROMPT TESTS
  describe("Prompts", () => {
    it("lists prompts via prompts/list", async () => {
      await rpc("initialize", 18, {
        protocolVersion: "2025-11-25",
        capabilities: {},
        clientInfo: { name: "step-03-test", version: "1.0.0" }
      });
      await rpc("notifications/initialized", null);

      const result = await rpc("prompts/list", 19);

      const prompts = (
        result?.result as unknown as {
          prompts: Array<{ name: string; title?: string }>;
        }
      ).prompts;

      expect(prompts.length).toBeGreaterThanOrEqual(1);
      const ourPrompt = prompts.find((p) => p.name === "summarize_notes");
      expect(ourPrompt).toBeDefined();
      expect(ourPrompt?.title).toBe("Summarize Notes");
    });

    it("retrieves prompt without tag via prompts/get", async () => {
      await rpc("initialize", 20, {
        protocolVersion: "2025-11-25",
        capabilities: {},
        clientInfo: { name: "step-03-test", version: "1.0.0" }
      });
      await rpc("notifications/initialized", null);

      const result = await rpc("prompts/get", 21, {
        name: "summarize_notes",
        arguments: {}
      });

      const messages = (
        result?.result as unknown as {
          messages: Array<{ role: string; content: { type: string; text: string } }>;
        }
      ).messages;

      expect(messages.length).toBe(1);
      expect(messages[0].role).toBe("user");
      expect(messages[0].content.text).toContain("summarize the user's Stockroom notes");
      expect(messages[0].content.text).toContain("Include all notes");
    });

    it("retrieves prompt with tag via prompts/get", async () => {
      await rpc("initialize", 22, {
        protocolVersion: "2025-11-25",
        capabilities: {},
        clientInfo: { name: "step-03-test", version: "1.0.0" }
      });
      await rpc("notifications/initialized", null);

      const result = await rpc("prompts/get", 23, {
        name: "summarize_notes",
        arguments: { tag: "sales" }
      });

      const messages = (
        result?.result as unknown as {
          messages: Array<{ role: string; content: { type: string; text: string } }>;
        }
      ).messages;

      expect(messages.length).toBe(1);
      expect(messages[0].role).toBe("user");
      expect(messages[0].content.text).toContain('category "sales"');
    });
  });

  // NOTIFICATION TESTS
  describe("Notifications", () => {
    it("publishes resourcesChanged on successful create_note", async () => {
      // Spy should already be set up in beforeEach
      expect(resourcesChangedSpy).toHaveBeenCalledTimes(0);

      const createResponse = await callTool(
        "create_note",
        {
          title: "Notification Test",
          content: "Test notification",
          category: "general"
        },
        24
      );

      expect(createResponse.result?.isError).not.toBe(true);
      expect(resourcesChangedSpy).toHaveBeenCalledTimes(1);
    });

    it("publishes resourcesChanged on successful delete_note", async () => {
      // Create a note first
      const createResponse = await callTool(
        "create_note",
        {
          title: "To Be Deleted",
          content: "Will delete",
          category: "general"
        },
        25
      );
      const created = getStructuredOutput<{ note: Note; message: string }>(
        createResponse
      );
      const noteId = created.note.id;

      // Reset spy count after create
      resourcesChangedSpy.mockClear();

      // Delete the note
      const deleteResponse = await callTool(
        "delete_note",
        { id: noteId },
        26
      );

      expect(deleteResponse.result?.isError).not.toBe(true);
      expect(resourcesChangedSpy).toHaveBeenCalledTimes(1);
    });

    it("does NOT publish resourcesChanged when create_note fails validation", async () => {
      resourcesChangedSpy.mockClear();

      const response = await callTool(
        "create_note",
        {
          title: "", // Invalid: empty title
          content: "Test",
          category: "general"
        },
        27
      );

      // Should fail validation
      expect(response.result?.isError).toBe(true);
      // Should not publish notification on failure
      expect(resourcesChangedSpy).toHaveBeenCalledTimes(0);
    });

    it("does NOT publish resourcesChanged when delete_note fails (note not found)", async () => {
      resourcesChangedSpy.mockClear();

      const response = await callTool(
        "delete_note",
        { id: "11111111-1111-1111-1111-111111111111" },
        28
      );

      // Should fail - note not found
      expect(response.result?.isError).toBe(true);
      // Should not publish notification on failure
      expect(resourcesChangedSpy).toHaveBeenCalledTimes(0);
    });
  });
});