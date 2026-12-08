import { env } from "cloudflare:workers";
import { McpServer, ResourceTemplate } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { z } from "zod";

const categories = ["general", "sales", "follow_up", "meeting"] as const;

const noteSchema = z.object({
  id: z.string(),
  title: z.string(),
  content: z.string(),
  category: z.enum(categories),
  createdAt: z.string()
});

type Note = z.infer<typeof noteSchema>;

const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : "An unexpected error occurred.";

let notifier: { resourcesChanged: () => void } | undefined;

function createServer() {
  const server = new McpServer({
    name: "learn-mcp-step-03",
    version: "1.0.0"
  }, {
    capabilities: {
      resources: { listChanged: true }
    }
  });

  // 1. LIST NOTES (tool)
  server.registerTool(
    "list_notes",
    {
      title: "List Notes",
      description:
        "Retrieve saved Stockroom notes. Optionally filter by category and limit the number of results. Use this when the user wants to see, browse, or find notes across the collection.",
      inputSchema: {
        category: z
          .enum(categories)
          .optional()
          .describe("Only return notes in this category."),
        limit: z
          .number()
          .int()
          .min(1)
          .max(100)
          .default(50)
          .describe("Maximum number of notes to return. Defaults to 50.")
      },
      outputSchema: {
        notes: z.array(noteSchema),
        count: z.number()
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false
      }
    },
    async ({ category, limit }) => {
      try {
        const notes: Note[] = [];
        let cursor: string | undefined;

        do {
          const page = await env.NOTES.list({
            prefix: "note:",
            limit: 1000,
            ...(cursor ? { cursor } : {})
          });

          const pageNotes = await Promise.all(
            page.keys.map(async (key) =>
              env.NOTES.get<Note>(key.name, "json")
            )
          );

          for (const note of pageNotes) {
            if (!note) continue;
            if (category && note.category !== category) continue;

            notes.push(note);
          }

          if (notes.length >= limit || page.list_complete) {
            break;
          }

          cursor = page.cursor;
        } while (cursor);

        notes.sort(
          (a, b) =>
            new Date(b.createdAt).getTime() -
            new Date(a.createdAt).getTime()
        );

        const result = {
          notes: notes.slice(0, limit),
          count: Math.min(notes.length, limit)
        };

        return {
          content: [
            {
              type: "text" as const,
              text: JSON.stringify(result, null, 2)
            }
          ],
          structuredContent: result
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text" as const,
              text: `Could not list notes: ${errorMessage(error)}`
            }
          ],
          isError: true
        };
      }
    }
  );

  // 2. GET ONE NOTE (tool)
  server.registerTool(
    "get_note",
    {
      title: "Get Note",
      description:
        "Retrieve one saved Stockroom note using its exact ID. Use this when the user asks to view, read, or inspect a particular note.",
      inputSchema: {
        id: z
          .string()
          .uuid()
          .describe("The unique ID of the note to retrieve.")
      },
      outputSchema: {
        note: noteSchema
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false
      }
    },
    async ({ id }) => {
      try {
        const note = await env.NOTES.get<Note>(`note:${id}`, "json");

        if (!note) {
          return {
            content: [
              {
                type: "text" as const,
                text: `No note was found with ID "${id}". Use list_notes to find existing note IDs.`
              }
            ],
            isError: true
          };
        }

        const result = { note };

        return {
          content: [
            {
              type: "text" as const,
              text: JSON.stringify(result, null, 2)
            }
          ],
          structuredContent: result
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text" as const,
              text: `Could not retrieve note: ${errorMessage(error)}`
            }
          ],
          isError: true
        };
      }
    }
  );

  // 3. CREATE NOTE (tool)
  server.registerTool(
    "create_note",
    {
      title: "Create Note",
      description:
        "Create and permanently save a Stockroom note about a customer, sales opportunity, follow-up, or meeting. Requires a short title and note content. Category defaults to general. Use this when the user asks to remember, record, or save information.",
      inputSchema: {
        title: z
          .string()
          .trim()
          .min(1)
          .max(120)
          .describe("A short, descriptive title for the note."),
        content: z
          .string()
          .trim()
          .min(1)
          .max(5000)
          .describe("The details to save in the note."),
        category: z
          .enum(categories)
          .default("general")
          .describe(
            "Note category: general, sales, follow_up, or meeting."
          )
      },
      outputSchema: {
        note: noteSchema,
        message: z.string()
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false
      }
    },
    async ({ title, content, category }) => {
      try {
        const note: Note = {
          id: crypto.randomUUID(),
          title,
          content,
          category,
          createdAt: new Date().toISOString()
        };

        await env.NOTES.put(
          `note:${note.id}`,
          JSON.stringify(note)
        );

        // Notify subscribers that the resource list has changed
        notifier?.resourcesChanged();

        const result = {
          note,
          message: "Note created and saved successfully."
        };

        return {
          content: [
            {
              type: "text" as const,
              text: JSON.stringify(result, null, 2)
            }
          ],
          structuredContent: result
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text" as const,
              text: `Could not create note: ${errorMessage(error)}`
            }
          ],
          isError: true
        };
      }
    }
  );

  // 4. DELETE NOTE (tool)
  server.registerTool(
    "delete_note",
    {
      title: "Delete Note",
      description:
        "Permanently delete one saved Stockroom note using its exact ID. Use this only when the user explicitly asks to delete or remove a particular note. Retrieve the note first if its ID is unknown.",
      inputSchema: {
        id: z
          .string()
          .uuid()
          .describe("The unique ID of the note to delete.")
      },
      outputSchema: {
        id: z.string(),
        deleted: z.boolean(),
        message: z.string()
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false
      }
    },
    async ({ id }) => {
      try {
        const key = `note:${id}`;
        const existingNote = await env.NOTES.get(key);

        if (!existingNote) {
          return {
            content: [
              {
                type: "text" as const,
                text: `Cannot delete note: no note exists with ID "${id}". Use list_notes to find existing note IDs.`
              }
            ],
            isError: true
          };
        }

        await env.NOTES.delete(key);

        // Notify subscribers that the resource list has changed
        notifier?.resourcesChanged();

        const result = {
          id,
          deleted: true,
          message: "Note deleted successfully."
        };

        return {
          content: [
            {
              type: "text" as const,
              text: JSON.stringify(result, null, 2)
            }
          ],
          structuredContent: result
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text" as const,
              text: `Could not delete note: ${errorMessage(error)}`
            }
          ],
          isError: true
        };
      }
    }
  );

  // 5. RESOURCE TEMPLATE: note://{id}
  // Resources are read-only data the client/user chooses to attach
  server.registerResource(
    "note",
    new ResourceTemplate("note://{id}", {
      list: async () => {
        const notes: Note[] = [];
        let cursor: string | undefined;

        do {
          const page = await env.NOTES.list({
            prefix: "note:",
            limit: 1000,
            ...(cursor ? { cursor } : {})
          });

          const pageNotes = await Promise.all(
            page.keys.map(async (key) =>
              env.NOTES.get<Note>(key.name, "json")
            )
          );

          for (const note of pageNotes) {
            if (note) notes.push(note);
          }

          cursor = page.list_complete ? undefined : page.cursor;
        } while (cursor);

        notes.sort(
          (a, b) =>
            new Date(b.createdAt).getTime() -
            new Date(a.createdAt).getTime()
        );

        return {
          resources: notes.map((note) => ({
            uri: `note://${note.id}`,
            name: note.title,
            title: note.title,
            mimeType: "text/plain"
          }))
        };
      }
    }),
    {
      title: "Stockroom Note",
      mimeType: "text/plain"
    },
    async (uri) => {
      // Extract ID from note://{id} URI - URI is a URL object
      // For note://uuid, the hostname will be the uuid
      const id = uri.hostname || uri.pathname.slice(1);
      const note = await env.NOTES.get<Note>(`note:${id}`, "json");

      if (!note) {
        throw new Error(`Note not found: ${id}`);
      }

      return {
        contents: [
          {
            uri: uri.href,
            text: note.content
          }
        ]
      };
    }
  );

  // 6. PROMPT: summarize_notes
  // Prompts are message templates the user chooses to run
  server.registerPrompt(
    "summarize_notes",
    {
      title: "Summarize Notes",
      description:
        "Generate a summary of Stockroom notes, optionally filtered by category (tag). The model should use the list_notes tool and read note resources to produce the summary.",
      argsSchema: z.object({
        tag: z
          .enum(categories)
          .optional()
          .describe("Optional category to filter notes (general, sales, follow_up, meeting)")
      })
    },
    async ({ tag }) => {
      const filterInstruction = tag
        ? `Only include notes with category "${tag}".`
        : "Include all notes.";

      return {
        messages: [
          {
            role: "user",
            content: {
              type: "text",
              text:
                `Please summarize the user's Stockroom notes. ${filterInstruction} ` +
                `Use the list_notes tool to find relevant notes, then read each note resource ` +
                `to include its full content in your summary.`
            }
          }
        ]
      };
    }
  );

  return server;
}

// Create the handler ONCE at module scope
const handler = createMcpHandler(createServer);

// Capture the notifier AFTER handler creation for use in tool callbacks
notifier = handler.notify;

export { handler };

export default {
  fetch(request: Request, env: unknown, ctx: ExecutionContext) {
    return handler(request, env, ctx);
  }
} satisfies ExportedHandler;
