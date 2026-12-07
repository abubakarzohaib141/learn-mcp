
import { env } from "cloudflare:workers";

export type Role = "admin" | "member";

export type TenantRoute =
  | { tier: "shared"; databaseBinding: "HYPERDRIVE" }
  | { tier: "enterprise"; databaseBinding: "HYPERDRIVE_ENTERPRISE" };

export type TenantContext = TenantRoute & {
  userId: string;
  orgId: string;
  role: Role;
};

export function tenantKey(ctx: TenantContext, ...parts: string[]) {
  return ["org", encodeURIComponent(ctx.orgId), ...parts.map(encodeURIComponent)].join(":");
}

export function tenantObjectName(ctx: TenantContext) {
  return tenantKey(ctx, "user", ctx.userId);
}

export interface TenantEnvelope {
  orgId: string;
  userId: string;
  requestId: string;
}

interface MembershipRow {
  userId: string;
  orgId: string;
  role: string;
  tier: string;
  databaseBinding: string;
}

function resolveRoute(tier: string, databaseBinding: string): TenantRoute | null {
  if (tier === "shared" && databaseBinding === "HYPERDRIVE") {
    return { tier, databaseBinding };
  }
  if (tier === "enterprise" && databaseBinding === "HYPERDRIVE_ENTERPRISE") {
    return { tier, databaseBinding };
  }
  return null;
}

export async function lookupTenantRoute(orgId: string): Promise<TenantRoute | null> {
  const row = await env.AUTH_DB.prepare("SELECT tier, database_binding AS binding FROM tenants WHERE org_id = ?")
    .bind(orgId).first<{ tier: string; binding: string }>();
  return row ? resolveRoute(row.tier, row.binding) : null;
}

export async function resolveTenant(
  userId: string,
  organizationId: string
): Promise<TenantContext | null> {
  const result = await env.AUTH_DB
    .prepare(`
      SELECT
        m.user_id AS userId,
        m.organization_id AS orgId,
        m.role,
        t.tier,
        t.database_binding AS databaseBinding
      FROM member m
      JOIN tenants t ON t.org_id = m.organization_id
      WHERE m.user_id = ? AND m.organization_id = ?
      LIMIT 2
    `)
    .bind(userId, organizationId)
    .all<MembershipRow>();

  if (result.results.length !== 1) return null;
  const [membership] = result.results;

  const route = resolveRoute(membership.tier, membership.databaseBinding);
  if (!route || (membership.role !== "admin" && membership.role !== "member")) {
    return null;
  }

  return {
    userId: membership.userId,
    orgId: membership.orgId,
    role: membership.role,
    ...route
  };
}
