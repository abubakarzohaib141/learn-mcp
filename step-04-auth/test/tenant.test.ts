
import { describe, expect, it } from "vitest";
import {
  noteKey,
  notePrefix,
  canListCompanyMembers,
  type TenantIdentity
} from "../src/tenant";

describe("Tenant isolation", () => {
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

  it("creates a unique prefix for each user", () => {
    expect(notePrefix(userA)).not.toBe(notePrefix(userB));
  });

  it("scopes note keys to company and owner", () => {
    expect(noteKey(userA, "note-123")).toBe(
      "org:company-a:user:user-a:note:note-123"
    );
  });

  it("does not use the same key for different users", () => {
    expect(noteKey(userA, "note-123")).not.toBe(
      noteKey(userB, "note-123")
    );
  });

  it("allows admins to list company members", () => {
    expect(canListCompanyMembers(userA)).toBe(true);
  });

  it("denies members access to the admin tool", () => {
    expect(canListCompanyMembers(userB)).toBe(false);
  });
});
