import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

export function registerBadToolExample(server: McpServer) {
  server.registerTool(
    "do_stuff",
    {
      description: "Does stuff.",
      inputSchema: {
        data: z.string().optional()
      }
    },
    async ({ data }) => {
      return {
        content: [
          {
            type: "text" as const,
            text: `Done: ${data ?? "nothing"}`
          }
        ]
      };
    }
  );
}