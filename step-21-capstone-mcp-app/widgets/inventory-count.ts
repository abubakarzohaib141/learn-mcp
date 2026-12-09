export type InventoryProduct = {
  product_id: number;
  sku: string;
  name: string;
  on_hand: number;
  reorder_point: number;
  unit_cost: string;
};

export function getLowStockCount(data: {
  low_stock?: number;
  products?: InventoryProduct[];
}): number {
  return data.low_stock ?? data.products?.filter(
    product => product.on_hand <= product.reorder_point
  ).length ?? 0;
}
