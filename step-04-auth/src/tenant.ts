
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

  if (!result) return null;

  if (result.role !== "admin" && result.role !== "member") {
    return null;
  }

  return {
    userId: result.userId,
    organizationId: result.organizationId,
    role: result.role
  };
}

export function notePrefix(identity: TenantIdentity): string {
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

export async function hasExistingMembership(
  userId: string
): Promise<boolean> {
  const result = await env.AUTH_DB
    .prepare("SELECT 1 FROM member WHERE user_id = ? LIMIT 1")
    .bind(userId)
    .first();

  return result !== null;
}
