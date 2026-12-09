import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TenantContext } from "../src/tenant";
import type { forTenant } from "../src/database";
import type pg from "pg";

const fakes = vi.hoisted(() => ({ query: vi.fn() }));

import { admitUsage, applyStripeEventForTenant, limits, verifyStripeSignature } from "../src/billing";

const secret = "billing-webhook-test-secret";
const withFakeTenant: typeof forTenant = async (database, _access, run) =>
  run({ query: fakes.query } as unknown as pg.Client, database.organizationId);

function hex(bytes: ArrayBuffer) {
  return [...new Uint8Array(bytes)].map(value => value.toString(16).padStart(2, "0")).join("");
}

async function signed(payload: string, timestamp = Math.floor(Date.now() / 1000)) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const digest = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${timestamp}.${payload}`));
  return `t=${timestamp},v1=${hex(digest)}`;
}

function makeEnv(route: { tier: string; database_binding: string } | null = { tier: "shared", database_binding: "HYPERDRIVE" }) {
  const first = vi.fn(async () => route);
  const prepare = vi.fn(() => ({ bind: vi.fn(() => ({ first })) }));
  return {
    env: {
      STRIPE_WEBHOOK_SECRET: secret,
      HYPERDRIVE: { connectionString: "postgres://unused" },
      AUTH_DB: { prepare }
    } as unknown as Env,
    first
  };
}

describe("Step 20 billing security", () => {
  beforeEach(() => fakes.query.mockReset());

  it("validates webhook signatures using Web Crypto and rejects tampering", async () => {
    const payload = JSON.stringify({ id: "evt_test", type: "checkout.session.completed" });
    const signature = await signed(payload);
    expect(await verifyStripeSignature(payload, signature, secret)).toBe(true);
    expect(await verifyStripeSignature(payload + " ", signature, secret)).toBe(false);
    expect(await verifyStripeSignature(payload, signature.replace(/v1=./, "v1=f"), secret)).toBe(false);
  });

  it("rejects stale webhook signatures", async () => {
    const payload = JSON.stringify({ id: "evt_old", type: "checkout.session.completed" });
    const signature = await signed(payload, Math.floor(Date.now() / 1000) - 301);
    expect(await verifyStripeSignature(payload, signature, secret)).toBe(false);
  });

  it("activates the plan from the stored checkout row, not Stripe metadata", async () => {
    fakes.query
      .mockResolvedValueOnce({ rows: [{ org_id: "company-a", plan: "pro" }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ event_id: "evt_paid" }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 1 });
    const client = { query: fakes.query } as unknown as pg.Client;
    const event = {
      id: "evt_paid",
      type: "checkout.session.completed",
      data: { object: {
        id: "cs_saved",
        metadata: { org_id: "company-a", plan: "team" },
        customer: "cus_saved",
        subscription: "sub_saved"
      } }
    };
    expect(await applyStripeEventForTenant(client, "company-a", event)).toBe(true);
    const activation = fakes.query.mock.calls.find(([sql]) => String(sql).startsWith("INSERT INTO billing.company_plans"));
    expect(activation?.[1]).toEqual(["company-a", "pro", "cus_saved", "sub_saved"]);
  });

  it("ignores a checkout session that has no matching local checkout record", async () => {
    fakes.query.mockResolvedValueOnce({ rows: [], rowCount: 0 });
    const client = { query: fakes.query } as unknown as pg.Client;
    const event = {
      id: "evt_unknown",
      type: "checkout.session.completed",
      data: { object: { id: "cs_unknown", metadata: { org_id: "company-a", plan: "team" } } }
    };
    expect(await applyStripeEventForTenant(client, "company-a", event)).toBe(false);
    expect(fakes.query).toHaveBeenCalledTimes(1);
  });

  it("deduplicates a webhook event before applying the plan update", async () => {
    fakes.query
      .mockResolvedValueOnce({ rows: [{ org_id: "company-a", plan: "team" }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 });
    const client = { query: fakes.query } as unknown as pg.Client;
    const event = {
      id: "evt_duplicate",
      type: "checkout.session.completed",
      data: { object: { id: "cs_saved", metadata: { org_id: "company-a" } } }
    };
    await applyStripeEventForTenant(client, "company-a", event);
    expect(fakes.query).toHaveBeenCalledTimes(2);
  });

  it("enforces the free-plan limit and restores the counter after a denied call", async () => {
    expect(limits.free).toBe(100);
    fakes.query
      .mockResolvedValueOnce({ rows: [{ plan: "free", status: "active" }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ calls: 101 }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 1 });
    const { env } = makeEnv();
    const result = await admitUsage({
      orgId: "company-a", userId: "user-a", role: "admin", tier: "shared", databaseBinding: "HYPERDRIVE"
    } satisfies TenantContext, env, withFakeTenant);
    expect(result).toMatchObject({ allowed: false, plan: "free", monthly_limit: 100, used: 100 });
    expect(fakes.query).toHaveBeenCalledTimes(3);
  });
});
