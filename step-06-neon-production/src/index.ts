import { env } from "cloudflare:workers";
import { createMcpHandler } from "agents/mcp/server";
import { McpServer } from "@modelcontextprotocol/server";
import { requireMcpAuth } from "@better-auth/mcp";
import { z } from "zod";
import { auth, resource } from "./auth";
import { consentPage, signInPage } from "./auth-pages";
import { resolveTenant } from "./tenant";
import { forTenant } from "./database";
import {
  createOrder, createOrderInput, createOrderOutput, listOrders, listOrdersInput,
  listOrdersOutput, OrderInputError, salesSummaryInput, salesSummaryOutput, summarizeSales
} from "./orders";
import {
  answerQuestion, businessInput, businessOutput, compareDesigns, comparisonInput,
  comparisonOutput, describeSchema, schemaOutput
} from "./sales";

function toolResult<T extends Record<string, unknown>>(data: T, summary: string) {
  return {
    content: [{ type: "text" as const, text: `${summary}\n${JSON.stringify(data)}` }],
    structuredContent: data
  };
}

const readOnly = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };

const mcpHandler = createMcpHandler(({ authInfo }) => {
  const orgId = authInfo?.extra?.organizationId;
  if (typeof orgId !== "string") throw new Error("Missing verified company.");
  const database = { organizationId: orgId, connectionString: env.HYPERDRIVE.connectionString };

  async function salesResult<T extends Record<string, unknown>>(
    access: "read" | "write",
    run: (client: import("pg").Client, organizationId: string) => Promise<T>,
    summarize: (data: T) => string
  ) {
    try {
      const data = await forTenant(database, access, run);
      return toolResult(data, summarize(data));
    } catch (error) {
      if (!(error instanceof OrderInputError)) console.error("Step 06 could not complete a sales query.");
      const message = error instanceof OrderInputError ? error.message : access === "write"
        ? "The order could not be confirmed. Retry the same order with the same request ID."
        : "The sales database could not answer this request. Try again shortly.";
      return { isError: true as const, content: [{ type: "text" as const, text: message }] };
    }
  }

  const server = new McpServer({ name: "learn-mcp-step-06", version: "1.0.0" });

  server.registerTool("describe_schema", {
    description: "Explain the Stockroom sales tables and their columns and keys. Returns schema metadata only.",
    inputSchema: z.object({}),
    outputSchema: schemaOutput,
    annotations: readOnly
  }, () => salesResult("read", describeSchema, data => `Returned ${data.tables.length} sales table definitions.`));

  server.registerTool("answer_business_question", {
    description: "Answer a predefined Stockroom sales question for your company. Use the month filter for questions about a specific month and state the reporting period.",
    inputSchema: businessInput,
    outputSchema: businessOutput,
    annotations: readOnly
  }, input => salesResult("read",
    (client, tenantId) => answerQuestion(client, tenantId, input),
    data => `Returned ${data.rows.length} rows in USD for ${data.question}.`
  ));

  server.registerTool("compare_designs", {
    description: "Compare monthly revenue or revenue by city in the original spreadsheet and normalized sales tables. Use revenue_by_city to explain conflicting customer cities.",
    inputSchema: comparisonInput,
    outputSchema: comparisonOutput,
    annotations: readOnly
  }, input => salesResult("read",
    (client, tenantId) => compareDesigns(client, tenantId, input),
    data => `Found ${data.conflicts.length} conflicting customer city records and ${data.grouped_rows} grouped spreadsheet rows.`
  ));

  server.registerTool("list_orders", {
    description: "List recent Stockroom orders. Filter by dates, customer or product, and pass next_cursor with the same filters for the next page.",
    inputSchema: listOrdersInput,
    outputSchema: listOrdersOutput,
    annotations: readOnly
  }, input => salesResult("read",
    (client, tenantId) => listOrders(client, tenantId, input),
    data => `Returned ${data.orders.length} orders in USD.`
  ));

  server.registerTool("get_sales_summary", {
    description: "Summarize company revenue by month, product or customer. Rankings use revenue in USD.",
    inputSchema: salesSummaryInput,
    outputSchema: salesSummaryOutput,
    annotations: readOnly
  }, input => salesResult("read",
    (client, tenantId) => summarizeSales(client, tenantId, input),
    data => `Returned ${data.rows.length} revenue totals grouped by ${data.group_by}.`
  ));

  server.registerTool("create_order", {
    description: "Record a Stockroom order for an existing customer with existing product IDs. Use a fresh request ID for a new order and the same request ID on a retry. The server uses catalog prices.",
    inputSchema: createOrderInput,
    outputSchema: createOrderOutput,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false }
  }, input => salesResult("write",
    (client, tenantId) => createOrder(client, tenantId, input),
    data => data.reused ? `Order ${data.order_id} was already recorded.` : `Created order ${data.order_id}.`
  ));

  return server;
}, {
  legacy: "reject",
  corsOptions: false,
  allowedOriginHostnames: [
    new URL(resource).hostname,
    "localhost",
    "127.0.0.1",
    "chatgpt.com",
    "claude.ai"
  ]
});

const protectedMcpHandler = requireMcpAuth(
  auth,
  async (request, claims) => {
    if (!claims.sub || typeof claims.org_id !== "string") {
      return new Response("Forbidden: Reconnect with an active company membership.", { status: 403 });
    }

    const identity = await resolveTenant(claims.sub, claims.org_id);
    if (!identity) {
      return new Response("Forbidden: No company membership.", { status: 403 });
    }

    return mcpHandler.fetch(request, {
      authInfo: {
        token: request.headers.get("authorization")?.split(" ")[1] ?? "",
        clientId: typeof claims.client_id === "string" ? claims.client_id : "",
        scopes: typeof claims.scope === "string" ? claims.scope.split(" ") : [],
        extra: { organizationId: identity.organizationId }
      }
    });
  },
  { resource, requiredScopes: ["mcp:tools"] }
);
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
  const requestedHeaders =
    request.headers.get("access-control-request-headers");

  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, HEAD, OPTIONS",
      ...(requestedHeaders
        ? { "Access-Control-Allow-Headers": requestedHeaders }
        : {}),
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
      return withCors(await auth.handler(request));
    }

    if (url.pathname === "/mcp") {
      return withCors(await protectedMcpHandler(request));
    }

    if (url.pathname === "/sign-in" && request.method === "GET") {
      return signInPage();
    }

    if (url.pathname === "/consent" && request.method === "GET") {
      return consentPage();
    }

    if (url.pathname === "/") {
      return new Response(
        "Learn MCP Step 06 - Stockroom Sales",
        { status: 200 }
      );
    }

    return new Response("Not found", { status: 404 });
  }
} satisfies ExportedHandler;
