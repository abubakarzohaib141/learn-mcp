
import { describe, expect, it } from "vitest";
import { env } from "cloudflare:workers";
import { createNote, deleteNote, getNote, listNotes, listCompanyMembers } from "../src/notes";
import type { TenantIdentity } from "../src/tenant";

describe("Note isolation", () => {
  const userA: TenantIdentity = {
    userId: "user-a",
    organizationId: "company-a",
    role: "admin"
  };

  const userB: TenantIdentity = {
    userId: "user-b",
    organizationId: "company-a",
    role: "member"
  };

  it("does not let one user read another user's note", async () => {
    const note = await createNote(userA, {
      title: "User A's secret",
      content: "Only user A should see this.",
      category: "general"
    });

    expect(await getNote(userB, note.id)).toBeNull();
    expect(await getNote(userA, note.id)).not.toBeNull();
  });

  it("does not let one user list another user's notes", async () => {
    await createNote(userA, {
      title: "User A's note",
      content: "A's content.",
      category: "general"
    });

    const userBNotes = await listNotes(userB);
    expect(userBNotes.every((note) => note.title !== "User A's note")).toBe(true);
  });

  it("does not let one user delete another user's note", async () => {
    const note = await createNote(userA, {
      title: "User A's other note",
      content: "A's other content.",
      category: "general"
    });

    expect(await deleteNote(userB, note.id)).toBe(false);
    expect(await getNote(userA, note.id)).not.toBeNull();
  });

  it("rejects a non-admin member calling the admin-only tool", async () => {
    await expect(listCompanyMembers(userB)).rejects.toThrow(/FORBIDDEN/);
  });
});

describe("Admin member listing against D1", () => {
  it("returns company members for an admin", async () => {
    const now = Date.now();
    const organizationId = crypto.randomUUID();
    const adminUserId = crypto.randomUUID();
    const memberUserId = crypto.randomUUID();

    await env.AUTH_DB.batch([
      env.AUTH_DB.prepare(`
        INSERT INTO organization (id, name, slug, created_at)
        VALUES (?, ?, ?, ?)
      `).bind(organizationId, "Test Co", `test-co-${organizationId}`, now),

      env.AUTH_DB.prepare(`
        INSERT INTO "user" (id, name, email, email_verified, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `).bind(adminUserId, "Admin User", `admin-${adminUserId}@example.com`, 1, now, now),

      env.AUTH_DB.prepare(`
        INSERT INTO "user" (id, name, email, email_verified, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `).bind(memberUserId, "Member User", `member-${memberUserId}@example.com`, 1, now, now),

      env.AUTH_DB.prepare(`
        INSERT INTO member (id, organization_id, user_id, role, created_at)
        VALUES (?, ?, ?, ?, ?)
      `).bind(crypto.randomUUID(), organizationId, adminUserId, "admin", now),

      env.AUTH_DB.prepare(`
        INSERT INTO member (id, organization_id, user_id, role, created_at)
        VALUES (?, ?, ?, ?, ?)
      `).bind(crypto.randomUUID(), organizationId, memberUserId, "member", now)
    ]);

    const admin: TenantIdentity = {
      userId: adminUserId,
      organizationId,
      role: "admin"
    };

    const members = await listCompanyMembers(admin) as Array<{ id: string; role: string }>;

    expect(members).toHaveLength(2);
    expect(members.map((member) => member.id).sort()).toEqual(
      [adminUserId, memberUserId].sort()
    );
  });
});
