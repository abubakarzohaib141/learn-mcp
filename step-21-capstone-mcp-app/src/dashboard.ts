import { z } from "zod";
import { listOrdersOutput, salesSummaryOutput } from "./orders";

export const dashboardInput = z.strictObject({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional(),
  limit: z.number().int().min(1).max(10).default(5)
});

export const dashboardOutput = z.object({
  month: dashboardInput.shape.month.nullable(),
  currency: z.literal("USD"),
  orders: listOrdersOutput.shape.orders,
  revenue: salesSummaryOutput.shape.rows,
  next_cursor: z.string().nullable()
});

