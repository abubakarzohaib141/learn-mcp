
import {
  McpServer,
  ResourceTemplate,
  createMcpHandler
} from "@modelcontextprotocol/server";
import { requireMcpAuth } from "@better-auth/mcp";
import { z } from "zod/v4";

import { auth, resource } from "./auth";
import { consentPage, signInPage } from "./auth-pages";

import {
  categories,
  listNotes,
  getNote,
  createNote,
  deleteNote,
  listCompanyMembers
} from "./notes";

import {
  resolveTenant,
  type TenantIdentity
} from "./tenant";

function createServer(identity: TenantIdentity) {
  const server = new McpServer({
    name: "learn-mcp-step-04",
    version: "1.0.0"
  });

  server.registerTool(
    "list_notes",
    {
      title: "List Notes",
      description: "List notes belonging to the authenticated user.",
      inputSchema: {
        category: z.enum(categories).optional(),
        limit: z.number().int().min(1).max(100).default(50)
      }
    },
    async ({ category, limit }) => {
      const notes = await listNotes(identity, category, limit);

      return {
        content: [{
          type: "text" as const,
          text: JSON.stringify(notes, null, 2)
        }]
      };
    }
  );

  server.registerTool(
    "get_note",
    {
      title: "Get Note",
      description: "Retrieve one of your own notes.",
      inputSchema: {
        id: z.string().uuid()
      }
    },
    async ({ id }) => {
      const note = await getNote(identity, id);

      if (!note) {
        return {
          content: [{
            type: "text" as const,
            text: "Note not found."
          }],
          isError: true
        };
      }

      return {
        content: [{
          type: "text" as const,
          text: JSON.stringify(note, null, 2)
        }]
      };
    }
  );

  server.registerTool(
    "create_note",
    {
      title: "Create Note",
      description: "Create a note for the authenticated user.",
      inputSchema: {
        title: z.string().trim().min(1).max(120),
        content: z.string().trim().min(1).max(5000),
        category: z.enum(categories).default("general")
      }
    },
    async ({ title, content, category }) => {
      const note = await createNote(identity, {
        title,
        content,
        category
      });

      return {
        content: [{
          type: "text" as const,
          text: JSON.stringify(note, null, 2)
        }]
      };
    }
  );

  server.registerTool(
    "delete_note",
    {
      title: "Delete Note",
      description: "Delete one of your own notes.",
      inputSchema: {
        id: z.string().uuid()
      }
    },
    async ({ id }) => {
      const deleted = await deleteNote(identity, id);

      if (!deleted) {
        return {
          content: [{
            type: "text" as const,
            text: "Note not found."
          }],
          isError: true
        };
      }

      return {
        content: [{
          type: "text" as const,
          text: JSON.stringify({
            id,
            deleted: true,
            message: "Note deleted successfully."
          })
        }]
      };
    }
  );

  server.registerTool(
    "list_company_members",
    {
      title: "List Company Members",
      description: "Admin-only tool to list company members.",
      inputSchema: {}
    },
    async () => {
      try {
        const members = await listCompanyMembers(identity);

        return {
          content: [{
            type: "text" as const,
            text: JSON.stringify(members, null, 2)
          }]
        };
      } catch {
        return {
          content: [{
            type: "text" as const,
            text: "403 Forbidden: Admin role required."
          }],
          isError: true
        };
      }
    }
  );

  server.registerResource(
    "note",
    new ResourceTemplate("note://{id}", {
      list: async () => {
        const notes = await listNotes(identity, undefined, 100);

        return {
          resources: notes.map((note) => ({
            uri: `note://${note.id}`,
            name: note.title,
            title: note.title
          }))
        };
      }
    }),
    {
      title: "Stockroom Note",
      mimeType: "text/plain"
    },
    async (uri) => {
      const id = uri.hostname || uri.pathname.slice(1);
      const note = await getNote(identity, id);

      if (!note) {
        throw new Error("Note not found.");
      }

      return {
        contents: [{
          uri: uri.href,
          text: note.content,
          mimeType: "text/plain"
        }]
      };
    }
  );

  server.registerPrompt(
    "summarize_notes",
    {
      title: "Summarize Notes",
      description: "Summarize the authenticated user's notes.",
      argsSchema: {
        tag: z.enum(categories).optional()
      }
    },
    async ({ tag }) => ({
      messages: [{
        role: "user",
        content: {
          type: "text",
          text: `Summarize the user's Stockroom notes. ${
            tag
              ? `Only include category ${tag}.`
              : "Include all categories."
          } Use list_notes and read the note resources.`
        }
      }]
    })
  );

  return server;
}

const protectedMcpHandler = requireMcpAuth(
  auth,
  async (request, claims) => {
    const userId = claims.sub;

    if (!userId) {
      return new Response("Unauthorized", {
        status: 401
      });
    }

    const identity = await resolveTenant(userId);

    if (!identity) {
      return new Response("Forbidden: No company membership.", {
        status: 403
      });
    }

    const handler = createMcpHandler(
      () => createServer(identity),
      {
        legacy: "reject"
      }
    );

    return handler.fetch(request);
  },
  {
    resource
  }
);

// Claude.ai and ChatGPT run their MCP connector from inside the browser, so
// cross-origin fetches to /mcp, the OAuth endpoints and the discovery
// documents need CORS headers for the browser to read the response. There's
// no cross-origin cookie session to protect here (MCP auth is bearer-token
// only), so a permissive origin is the same tradeoff MCP SDKs themselves make
// for their own metadata responses.
function withCors(response: Response): Response {
  const headers = new Headers(response.headers);
  headers.set("Access-Control-Allow-Origin", "*");
  headers.append("Vary", "Origin");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

function corsPreflightResponse(request: Request): Response {
  const requestedHeaders = request.headers.get("access-control-request-headers");
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, HEAD, OPTIONS",
      ...(requestedHeaders ? { "Access-Control-Allow-Headers": requestedHeaders } : {}),
      Vary: "Origin, Access-Control-Request-Headers"
    }
  });
}

export default {
  async fetch(request: Request): Promise<Response> {
    if (request.method === "OPTIONS") {
      return corsPreflightResponse(request);
    }

    const url = new URL(request.url);

    if (
      url.pathname.startsWith("/api/auth/") ||
      url.pathname.startsWith("/.well-known/")
    ) {
      // RFC 8414 / RFC 9728 require the OAuth discovery documents at the
      // literal domain root, not under Better Auth's own basePath, so these
      // requests must reach auth.handler too for MCP clients to find them.
      return withCors(await auth.handler(request));
    }

    if (url.pathname === "/mcp") {
      return withCors(await protectedMcpHandler(request));
    }

    // Better Auth's oauth-provider redirects here mid-flow (see auth.ts's
    // mcp() config: loginPage/consentPage) but renders no UI itself — these
    // routes are what let the authorization_code flow actually complete.
    if (url.pathname === "/sign-in" && request.method === "GET") {
      return signInPage();
    }

    if (url.pathname === "/consent" && request.method === "GET") {
      return consentPage();
    }

    if (url.pathname === "/") {
      return new Response(
        "Learn MCP Step 04 - Protected Stockroom MCP Server",
        { status: 200 }
      );
    }

    return new Response("Not found", {
      status: 404
    });
  }
} satisfies ExportedHandler;
