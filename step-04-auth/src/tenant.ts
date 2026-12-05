
import { env } from "cloudflare:workers";

export type Role = "admin" | "member";

export interface TenantIdentity {
  userId: string;
  organizationId: string;
  role: Role;
}

interface MembershipRow {
  userId: string;
  organizationId: string;
  role: string;
}

export async function resolveTenant(
  userId: string
): Promise<TenantIdentity | null> {
  const result = await env.AUTH_DB
    .prepare(`
      SELECT
        user_id AS userId,
        organization_id AS organizationId,
        role
      FROM member
      WHERE user_id = ?
      ORDER BY created_at ASC
      LIMIT 1
    `)
    .bind(userId)
    .first<MembershipRow>();

  if (!result) {
    return null;
  }

  if (result.role !== "admin" && result.role !== "member") {
    return null;
  }

  return {
    userId: result.userId,
    organizationId: result.organizationId,
    role: result.role
  };
}

export function notePrefix(
  identity: TenantIdentity
): string {
  return `org:${identity.organizationId}:user:${identity.userId}:note:`;
}

export function noteKey(
  identity: TenantIdentity,
  noteId: string
): string {
  return `${notePrefix(identity)}${noteId}`;
}

export function canListCompanyMembers(
  identity: TenantIdentity
): boolean {
  return identity.role === "admin";
}

/**
 * Every user is meant to belong to exactly one company (their personal
 * company, created on first sign-in). `resolveTenant` picks a single
 * membership row deterministically, but that guarantee only holds if a
 * second membership can never be created in the first place — otherwise
 * which company a user's notes and role resolve to would depend on row
 * order rather than on anything the user actually chose. Called from the
 * organization plugin's `beforeAddMember` / `beforeAcceptInvitation` hooks
 * to block that before it happens.
 */
export async function hasExistingMembership(
  userId: string
): Promise<boolean> {
  const result = await env.AUTH_DB
    .prepare(`SELECT 1 FROM member WHERE user_id = ? LIMIT 1`)
    .bind(userId)
    .first();

  return result !== null;
}
