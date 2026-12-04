
import { McpServer } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { z } from "zod";

function createServer() {
  const server = new McpServer({
    name: "learn-mcp-step-01",
    version: "1.0.0"
  });

  server.registerTool(
    "greet",
    {
      description: "Greets a person by name.",
      inputSchema: {
        name: z.string().min(1).describe("The name of the person to greet")
      }
    },
    async ({ name }) => ({
      content: [
        {
          type: "text",
          text: `Hello, ${name}! Welcome to your first MCP server.`
        }
      ]
    })
  );

  server.registerTool(
    "get_time",
    {
      description: "Returns the current date and time for an optional timezone.",
      inputSchema: {
        timezone: z
          .string()
          .optional()
          .describe("An IANA timezone, for example Asia/Karachi or America/New_York")
      }
    },
    async ({ timezone }) => {
      const selectedTimezone = timezone ?? "UTC";

      try {
        const currentTime = new Intl.DateTimeFormat("en-US", {
          dateStyle: "full",
          timeStyle: "long",
          timeZone: selectedTimezone
        }).format(new Date());

        return {
          content: [
            {
              type: "text",
              text: `Current time in ${selectedTimezone}: ${currentTime}`
            }
          ]
        };
      } catch {
        return {
          content: [
            {
              type: "text",
              text: `Invalid timezone: ${selectedTimezone}. Use a valid IANA timezone.`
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
