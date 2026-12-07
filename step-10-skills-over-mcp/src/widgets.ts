import type { McpServer } from "@modelcontextprotocol/server";
import { registerAppResource, RESOURCE_MIME_TYPE } from "@modelcontextprotocol/ext-apps/server";
import { widgetHtml } from "../dist/widget-html";

export const widgetUris = {
  orders: "ui://stockroom/orders.html",
  sales: "ui://stockroom/sales.html",
  orderForm: "ui://stockroom/order-form-v2.html"
} as const;

export function registerWidgets(server: McpServer) {
  const titles = { orders: "Orders table", sales: "Sales chart", orderForm: "Order entry form" } as const;
  for (const key of ["orders", "sales", "orderForm"] as const) {
    const uri = widgetUris[key];
    const meta = { ui: { csp: { connectDomains: [], resourceDomains: [] } } };
    registerAppResource(server, titles[key], uri, { mimeType: RESOURCE_MIME_TYPE, _meta: meta }, async () => ({
      contents: [{ uri, mimeType: RESOURCE_MIME_TYPE, text: widgetHtml(key), _meta: meta }]
    }));
  }
}
