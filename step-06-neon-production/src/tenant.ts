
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
  userId: string,
  organizationId: string
): Promise<TenantIdentity | null> {
  const result = await env.AUTH_DB
    .prepare(`
      SELECT
        user_id AS userId,
        organization_id AS organizationId,
        role
      FROM member
      WHERE user_id = ? AND organization_id = ?
      LIMIT 2
    `)
    .bind(userId, organizationId)
    .all<MembershipRow>();

  if (result.results.length !== 1) return null;
  const [membership] = result.results;

  if (membership.role !== "admin" && membership.role !== "member") {
    return null;
  }

  return {
    userId: membership.userId,
    organizationId: membership.organizationId,
    role: membership.role
  };
}

export async function companyForToken(userId: string): Promise<string | undefined> {
  const { results } = await env.AUTH_DB
    .prepare("SELECT organization_id FROM member WHERE user_id = ? LIMIT 2")
    .bind(userId)
    .all<{ organization_id: string }>();
  return results.length === 1 ? results[0].organization_id : undefined;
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
