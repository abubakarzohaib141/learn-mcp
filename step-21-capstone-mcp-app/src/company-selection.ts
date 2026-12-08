import { env } from "cloudflare:workers";
import { APIError } from "better-auth/api";
import { getOAuthProviderState, type OAuthOptions, type Scope } from "@better-auth/oauth-provider";
import { resolveTenant } from "./tenant";

const selectionLifetimeMs = 10 * 60 * 1000;

export async function listMemberships(userId: string) {
  const { results } = await env.AUTH_DB.prepare(`
    SELECT o.id, o.name, m.role
    FROM member m JOIN organization o ON o.id = m.organization_id
    WHERE m.user_id = ? AND m.role IN ('admin', 'member')
    ORDER BY o.name COLLATE NOCASE, o.id
  `).bind(userId).all<{ id: string; name: string; role: string }>();
  return results;
}

async function requestKey() {
  const state = await getOAuthProviderState();
  if (!state?.query) {
    throw new APIError("BAD_REQUEST", { message: "Restart the connector sign-in." });
  }
  const params = new URLSearchParams(state.query);
  const challenge = params.get("code_challenge");
  if (!challenge || params.get("code_challenge_method") !== "S256") {
    throw new APIError("BAD_REQUEST", { message: "This connector requires PKCE with S256." });
  }

  // Keep a choice specific to its OAuth request. Consent may change the scopes or prompt.
  const identity = JSON.stringify([
    params.get("client_id"), params.get("redirect_uri"), params.get("state"),
    challenge, params.getAll("resource")
  ]);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(identity));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

export function companyPicker(trustedOrigin: string): NonNullable<OAuthOptions<Scope[]>["postLogin"]> {
  return {
    page: "/choose-company",
    async shouldRedirect({ headers, user, session, isContinuation }) {
      if (!isContinuation) return true;

      const orgId = headers.get("x-stockroom-company");
      if (headers.get("origin") !== trustedOrigin ||
          !orgId || !/^[a-zA-Z0-9_-]{1,128}$/.test(orgId) ||
          !await resolveTenant(user.id, orgId)) {
        throw new APIError("FORBIDDEN", { message: "Choose a company where you are a member." });
      }

      const key = await requestKey();
      const now = Date.now();
      await env.AUTH_DB.batch([
        env.AUTH_DB.prepare("DELETE FROM oauth_company_selection WHERE expires_at <= ?").bind(now),
        env.AUTH_DB.prepare(`
          INSERT INTO oauth_company_selection (session_id, request_key, org_id, expires_at)
          VALUES (?, ?, ?, ?)
          ON CONFLICT (session_id, request_key) DO NOTHING
        `).bind(session.id, key, orgId, now + selectionLifetimeMs)
      ]);
      const selected = await findSelection(session.id, key);
      if (selected !== orgId) {
        throw new APIError("CONFLICT", { message: "This connection already has a company. Start a new connection to switch." });
      }
      return false;
    },
    async consentReferenceId({ user, session }) {
      const orgId = await findSelection(session.id, await requestKey());
      if (!orgId || !await resolveTenant(user.id, orgId)) {
        throw new APIError("FORBIDDEN", { message: "This connection needs a current company selection." });
      }
      return orgId;
    }
  };
}

async function findSelection(sessionId: string, key: string) {
  const row = await env.AUTH_DB.prepare(`
    SELECT org_id FROM oauth_company_selection
    WHERE session_id = ? AND request_key = ? AND expires_at > ?
  `).bind(sessionId, key, Date.now()).first<{ org_id: string }>();
  return row?.org_id;
}

