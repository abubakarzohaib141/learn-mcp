import { expect, it } from "vitest";
import { taskView } from "../src/tasks";

const run = "8e4778b2-493a-4fec-8f43-ae831cab6320";
const date = new Date("2026-12-07T00:00:00Z");
const base = { year: 2026, first_year: 2025, created_at: date, updated_at: date, reason: null, summary: null };

it("maps report states to task progress, elicitation and terminal results", () => {
  expect(taskView(run, { ...base, status: "collecting" })).toMatchObject({ taskId: run, status: "working" });
  expect(taskView(run, { ...base, status: "input_required" })).toMatchObject({
    status: "input_required", inputRequests: { "report-range": { method: "elicitation/create" } }
  });
  expect(taskView(run, { ...base, status: "refused", reason: "Owner lost access." })).toMatchObject({
    status: "cancelled", statusMessage: "Owner lost access."
  });
  expect(taskView(run, { ...base, status: "published",
    summary: { currency: "USD", revenue_cents: 250, orders: 1, by_month: {}, by_product: {}, by_customer: {} }
  })).toMatchObject({ status: "completed", result: { structuredContent: { summary: { revenue_cents: 250 } } } });
});

