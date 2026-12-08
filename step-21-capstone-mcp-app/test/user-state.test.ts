import { env } from "cloudflare:workers";
import { runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { expect, it } from "vitest";
import { stateOf } from "../src/user-state";

function context(orgId: string, userId: string) {
  return { orgId, userId, role: "admin", tier: "shared", databaseBinding: "HYPERDRIVE" } as const;
}

it("limits concurrent writes without sharing quota across companies", async () => {
  const user = crypto.randomUUID();
  const first = stateOf(context("company-a", user), env);
  const second = stateOf(context("company-b", user), env);
  const results = await Promise.all(Array.from({ length: 22 }, () => first.admitWrite()));
  expect(results.filter(retry => retry === 0)).toHaveLength(20);
  expect(results.filter(retry => retry > 0)).toHaveLength(2);
  expect(await second.admitWrite()).toBe(0);
});

it("keeps drafts separate and preserves the request ID until the order is saved", async () => {
  const id = crypto.randomUUID();
  const first = stateOf(context("company-a", id), env);
  const second = stateOf(context("company-b", id), env);
  await first.add({ customer_id: 1, sold_on: "2027-04-01", product_id: 1, quantity: 2 });
  expect(await second.view()).toEqual({ draft: null });
  const submission = await first.beginSubmission();
  expect(submission.order?.customer_id).toBe(1);
  expect(await first.beginSubmission()).toEqual(submission);
  expect(await first.clear()).toBe(false);
  await first.finishSubmission(submission.order!.request_id, true);
  expect(await first.view()).toEqual({ draft: null });
});

it("clears an expired draft when its alarm runs", async () => {
  const state = stateOf(context("company-a", crypto.randomUUID()), env);
  await state.add({ product_id: 1, quantity: 2 });
  await runInDurableObject(state, async (_object, objectState) => {
    const draft = await objectState.storage.get<Record<string, unknown>>("draft");
    expect(draft).toBeDefined();
    await objectState.storage.put("draft", { ...draft, expires_at: Date.now() - 1 });
  });
  expect(await runDurableObjectAlarm(state)).toBe(true);
  await runInDurableObject(state, async (_object, objectState) => {
    expect(await objectState.storage.get("draft")).toBeUndefined();
  });
});

