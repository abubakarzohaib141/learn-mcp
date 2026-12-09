import { describe, expect, it } from "vitest";
import { getLowStockCount } from "../widgets/inventory-count";

describe("inventory widget low-stock count", () => {
  it("derives the count from listed products when KPI data is absent", () => {
    expect(getLowStockCount({ products: [
      { product_id: 1, sku: "A", name: "A", on_hand: 2, reorder_point: 5, unit_cost: "1.00" },
      { product_id: 2, sku: "B", name: "B", on_hand: 9, reorder_point: 4, unit_cost: "1.00" },
      { product_id: 3, sku: "C", name: "C", on_hand: 4, reorder_point: 4, unit_cost: "1.00" }
    ] })).toBe(2);
  });

  it("uses an explicit KPI count when provided", () => {
    expect(getLowStockCount({ low_stock: 3, products: [] })).toBe(3);
  });
});
