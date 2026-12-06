
import { describe, expect, it } from "vitest";
import { env } from "cloudflare:workers";
import { auth } from "../src/auth";
import { hasExistingMembership, resolveTenant } from "../src/tenant";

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

describe("Single-company-per-user enforcement", () => {
  it("hasExistingMembership is false for a user with no company and true once they have one", async () => {
    const userId = await insertUser("Lone User");
    expect(await hasExistingMembership(userId)).toBe(false);

    const organizationId = await insertOrganization("Lone User's Company");
    await insertMember(organizationId, userId, "admin");

    expect(await hasExistingMembership(userId)).toBe(true);
  });

  it("rejects adding a second company for a user who already belongs to one", async () => {
    const userId = await insertUser("Already A Member");
    const firstOrgId = await insertOrganization("First Company");
    await insertMember(firstOrgId, userId, "admin");

    const secondOrgId = await insertOrganization("Second Company");

    await expect(
      auth.api.addMember({
        body: {
          userId,
          organizationId: secondOrgId,
          role: "member"
        }
      })
    ).rejects.toThrow(/already belongs to a company/);
  });

  it("resolves the token company and rejects a company without membership", async () => {
    const userId = await insertUser("Original Owner");
    const firstOrgId = await insertOrganization("Original Company");
    await insertMember(firstOrgId, userId, "admin");

    const identity = await resolveTenant(userId, firstOrgId);

    expect(identity).not.toBeNull();
    expect(identity?.organizationId).toBe(firstOrgId);
    expect(identity?.role).toBe("admin");
    expect(await resolveTenant(userId, crypto.randomUUID())).toBeNull();
  });
});
