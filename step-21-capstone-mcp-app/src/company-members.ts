import { env } from "cloudflare:workers";
import { z } from "zod";
import type { TenantContext } from "./tenant";

export const memberEmail = z.strictObject({ email: z.email().max(254).transform(email => email.toLowerCase()) });

// Use Better Auth's D1 organization schema. Keep the permission check in each
// mutation so a concurrent role change cannot race the write.
const currentAdmin = `EXISTS (
  SELECT 1 FROM member WHERE organization_id = ? AND user_id = ? AND role = 'admin'
)`;

export async function inviteMember(ctx: TenantContext, email: string) {
  const now = Date.now();
  const id = crypto.randomUUID();
  const result = await env.AUTH_DB.prepare(`
    INSERT INTO invitation (id, organization_id, email, role, status, expires_at, created_at, inviter_id)
    SELECT ?, ?, ?, 'member', 'pending', ?, ?, ?
    WHERE ${currentAdmin}
      AND NOT EXISTS (
        SELECT 1 FROM member JOIN "user" ON member.user_id = "user".id
        WHERE member.organization_id = ? AND lower("user".email) = ?
      )
      AND NOT EXISTS (
        SELECT 1 FROM invitation WHERE organization_id = ? AND email = ?
          AND status = 'pending' AND expires_at > ?
      )
    RETURNING id
  `).bind(id, ctx.orgId, email, now + 48 * 3600_000, now, ctx.userId,
    ctx.orgId, ctx.userId, ctx.orgId, email, ctx.orgId, email, now).first<{ id: string }>();
  if (result) return result.id;

  const pending = await env.AUTH_DB.prepare(`
    SELECT id FROM invitation WHERE organization_id = ? AND email = ?
      AND status = 'pending' AND expires_at > ? AND ${currentAdmin}
  `).bind(ctx.orgId, email, now, ctx.orgId, ctx.userId).first<{ id: string }>();
  return pending?.id;
}

export async function removeMember(ctx: TenantContext, email: string) {
  const result = await env.AUTH_DB.prepare(`
    DELETE FROM member
    WHERE organization_id = ? AND user_id <> ? AND ${currentAdmin}
      AND user_id IN (SELECT id FROM "user" WHERE lower(email) = ?)
  `).bind(ctx.orgId, ctx.userId, ctx.orgId, ctx.userId, email).run();
  return result.meta.changes > 0;
}

