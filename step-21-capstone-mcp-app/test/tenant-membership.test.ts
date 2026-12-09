
import { describe, expect, it } from "vitest";
import { env } from "cloudflare:workers";
import { auth } from "../src/auth";
import { resolveTenant, tenantKey, tenantObjectName, type TenantContext, type TenantEnvelope } from "../src/tenant";
import { listMemberships } from "../src/company-selection";
import { tenantDatabase } from "../src/tenant-router";

async function insertUser(name: string) {
  const id = crypto.randomUUID();
  const now = Date.now();

  await env.AUTH_DB
    .prepare(`
      INSERT INTO "user" (id, name, email, email_verified, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `)
    .bind(id, name, `${id}@example.com`, 1, now, now)
    .run();

  return id;
}

async function insertOrganization(name: string) {
  const id = crypto.randomUUID();
  const now = Date.now();

  await env.AUTH_DB
    .prepare(`
      INSERT INTO organization (id, name, slug, created_at)
      VALUES (?, ?, ?, ?)
    `)
    .bind(id, name, `slug-${id}`, now)
    .run();

  return id;
}

async function insertMember(organizationId: string, userId: string, role: string) {
  await env.AUTH_DB
    .prepare(`
      INSERT INTO member (id, organization_id, user_id, role, created_at)
      VALUES (?, ?, ?, ?, ?)
    `)
    .bind(crypto.randomUUID(), organizationId, userId, role, Date.now())
    .run();
}

describe("Membership lookup", () => {
  it("lists only the companies the user belongs to", async () => {
    const userId = await insertUser("Lone User");
    expect(await listMemberships(userId)).toEqual([]);

    const organizationId = await insertOrganization("Lone User's Company");
    await insertMember(organizationId, userId, "admin");

    expect(await listMemberships(userId)).toEqual([
      { id: organizationId, name: "Lone User's Company", role: "admin" }
    ]);
  });

  it("allows the server adapter to add a second company without changing the first", async () => {
    const userId = await insertUser("Already A Member");
    const firstOrgId = await insertOrganization("First Company");
    await insertMember(firstOrgId, userId, "admin");

    const secondOrgId = await insertOrganization("Second Company");

    await auth.api.addMember({
      body: { userId, organizationId: secondOrgId, role: "member" }
    });
    expect(await resolveTenant(userId, firstOrgId)).toMatchObject({ role: "admin" });
    expect(await resolveTenant(userId, secondOrgId)).toMatchObject({ role: "member" });
  });

  it("resolves the token company and rejects a company without membership", async () => {
    const userId = await insertUser("Original Owner");
    const firstOrgId = await insertOrganization("Original Company");
    await insertMember(firstOrgId, userId, "admin");

    const identity = await resolveTenant(userId, firstOrgId);

    expect(identity).not.toBeNull();
    expect(identity).toMatchObject({ orgId: firstOrgId, tier: "shared", databaseBinding: "HYPERDRIVE" });
    expect(identity?.role).toBe("admin");
    expect(await resolveTenant(userId, crypto.randomUUID())).toBeNull();
  });

  it("refuses a missing tenant route and never falls back when a dedicated binding is absent", async () => {
    const userId = await insertUser("Enterprise Owner");
    const orgId = await insertOrganization("Dedicated Company");
    await insertMember(orgId, userId, "admin");
    await expect(env.AUTH_DB.prepare("UPDATE tenants SET tier = 'enterprise' WHERE org_id = ?")
      .bind(orgId).run()).rejects.toThrow(/CHECK constraint/i);
    await env.AUTH_DB.prepare("UPDATE tenants SET tier = 'enterprise', database_binding = 'HYPERDRIVE_ENTERPRISE' WHERE org_id = ?")
      .bind(orgId).run();
    const identity = await resolveTenant(userId, orgId);
    expect(identity).toMatchObject({ tier: "enterprise", databaseBinding: "HYPERDRIVE_ENTERPRISE" });
    expect(() => tenantDatabase(identity!, { HYPERDRIVE: { connectionString: "shared-only" }, ENTERPRISE_DATABASES_ENABLED: "true" }))
      .toThrow("The company database is unavailable.");
    expect(() => tenantDatabase(identity!, {
      HYPERDRIVE: { connectionString: "shared-only" },
      HYPERDRIVE_ENTERPRISE: { connectionString: "shared-only" },
      ENTERPRISE_DATABASES_ENABLED: "false"
    })).toThrow("Dedicated enterprise databases are disabled in this deployment.");
    await env.AUTH_DB.prepare("DELETE FROM tenants WHERE org_id = ?").bind(orgId).run();
    expect(await resolveTenant(userId, orgId)).toBeNull();
  });
});

it("keeps tenant keys, object names, and message identities distinct", () => {
  const a: TenantContext = {
    orgId: "company:a", userId: "user:1", role: "member", tier: "shared", databaseBinding: "HYPERDRIVE"
  };
  const b = { ...a, orgId: "company", userId: "a:user:1" };
  expect(tenantKey(a, "settings")).toBe("org:company%3Aa:settings");
  expect(tenantKey(a, "settings")).not.toBe(tenantKey(b, "settings"));
  expect(tenantKey(a, "setting:key")).not.toBe(tenantKey(a, "setting", "key"));
  expect(tenantObjectName(a)).not.toBe(tenantObjectName(b));
  expect(tenantObjectName(a)).not.toBe(tenantObjectName({ ...a, userId: "user:2" }));
  const envelope: TenantEnvelope = { orgId: a.orgId, userId: a.userId, requestId: "request-1" };
  expect(JSON.parse(JSON.stringify(envelope))).toEqual(envelope);
});

