import { describe, expect, it, vi } from "vitest";
import type pg from "pg";
import {
  createPurchaseOrder,
  inventoryKpis,
  listInventory,
  listSuppliers
} from "../src/inventory";

function fakeClient(responses: Array<{ rows?: unknown[]; rowCount?: number }>) {
  const query = vi.fn(async (_sql: string, _params?: unknown[]) => responses.shift() ?? { rows: [], rowCount: 0 });
  return { client: { query } as unknown as pg.Client, query };
}

describe("inventory tenant scoping", () => {
  it("filters stock by the authenticated company and maps listed rows", async () => {
    const { client, query } = fakeClient([{
      rows: [
        { product_id: "1", sku: "TOTE-1", name: "Storage Tote", category: "Storage", weight_gm: 500, selling_price: "20.00", on_hand: "2", reorder_point: 5, unit_cost: "12.50" },
        { product_id: "2", sku: "LABEL-1", name: "Barcode Labels", category: "Supplies", weight_gm: null, selling_price: null, on_hand: "20", reorder_point: 10, unit_cost: "3.00" }
      ]
    }, { rows: [{ business_name: "Example Company", currency: "PKR" }] }]);
    const result = await listInventory(client, "company-a", { low_stock_only: false, limit: 20 });
    expect(result.products).toHaveLength(2);
    expect(result.products[0].on_hand).toBe(2);
    expect(result.currency).toBe("PKR");
    expect(result.products[0].weight_gm).toBe(500);
    expect(result.products[1].weight_gm).toBeNull();
    expect(query.mock.calls[0][0]).toContain("WHERE p.org_id = $1");
    expect(query.mock.calls[0][1]?.[0]).toBe("company-a");
  });

  it("only counts KPIs for the selected company", async () => {
    const { client, query } = fakeClient([
      { rows: [{ products: 3, low_stock: 2, inventory_value: "45.00" }] },
      { rows: [{ business_name: "Example Company", currency: "PKR" }] }
    ]);
    const result = await inventoryKpis(client, "company-a");
    expect(result).toEqual({ business_name: "Example Company", currency: "PKR", products_count: 3, low_stock: 2, inventory_value: "45.00" });
    expect(query.mock.calls[0][0]).toContain("WHERE p.org_id = $1");
    expect(query.mock.calls[0][1]?.[0]).toBe("company-a");
  });

  it("filters supplier lookup by the selected company", async () => {
    const { client, query } = fakeClient([{ rows: [{ supplier_id: "7", name: "Local Supply", email: "supply@example.com", lead_days: 4 }] }]);
    const result = await listSuppliers(client, "company-a");
    expect(result.suppliers[0].supplier_id).toBe(7);
    expect(query.mock.calls[0][0]).toContain("WHERE org_id = $1");
    expect(query.mock.calls[0][1]?.[0]).toBe("company-a");
  });

  it("refuses a supplier ID that is absent from the selected company", async () => {
    const { client, query } = fakeClient([{ rows: [], rowCount: 0 }]);
    await expect(createPurchaseOrder(client, "company-a", "user-a", {
      supplier_id: 9,
      items: [{ product_id: 1, quantity: 2 }]
    })).rejects.toThrow("Supplier not found in this company.");
    expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0][1]).toEqual(["company-a", 9]);
  });

  it("refuses product IDs that do not all belong to the selected company", async () => {
    const { client, query } = fakeClient([
      { rows: [{ ok: 1 }], rowCount: 1 },
      { rows: [{ product_id: 1, unit_cost: "2.00" }], rowCount: 1 }
    ]);
    await expect(createPurchaseOrder(client, "company-a", "user-a", {
      supplier_id: 9,
      items: [{ product_id: 1, quantity: 2 }, { product_id: 2, quantity: 3 }]
    })).rejects.toThrow("One or more products were not found in this company.");
    expect(query.mock.calls[1][0]).toContain("WHERE org_id = $1");
    expect(query.mock.calls[1][1]?.[0]).toBe("company-a");
    expect(query).toHaveBeenCalledTimes(2);
  });

  it("creates a draft purchase order only after company-scoped supplier and product lookups", async () => {
    const { client, query } = fakeClient([
      { rows: [{ ok: 1 }], rowCount: 1 },
      { rows: [{ product_id: 1, unit_cost: "2.00" }], rowCount: 1 },
      { rows: [{ po_id: "11", supplier_id: 9 }], rowCount: 1 },
      { rows: [], rowCount: 1 }
    ]);
    const result = await createPurchaseOrder(client, "company-a", "user-a", {
      supplier_id: 9,
      items: [{ product_id: 1, quantity: 2 }]
    });
    expect(result).toEqual({ po_id: 11, status: "draft", supplier_id: 9, items: 1 });
    expect(query.mock.calls[2][1]?.[0]).toBe("company-a");
  });
});
