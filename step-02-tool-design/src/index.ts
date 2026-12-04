
import { env } from "cloudflare:workers";
import { McpServer } from "@modelcontextprotocol/server";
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

function createServer() {
  const server = new McpServer({
    name: "learn-mcp-step-02",
    version: "1.0.0"
  });

  // 1. LIST NOTES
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

  // 2. GET ONE NOTE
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

  // 3. CREATE NOTE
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

  // 4. DELETE NOTE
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

  return server;
}

const handler = createMcpHandler(createServer);

export default {
  fetch(request, env, ctx) {
    return handler(request, env, ctx);
  }
} satisfies ExportedHandler;
