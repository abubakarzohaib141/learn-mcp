
import { env } from "cloudflare:workers";
import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { organization, jwt } from "better-auth/plugins";
import { mcp } from "@better-auth/mcp";
import { cimd } from "@better-auth/cimd";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { drizzle } from "drizzle-orm/d1";
import { fetchClientMetadataResource } from "./cimd-transport";
import { hasExistingMembership } from "./tenant";
import * as schema from "./db/auth.schema";

const baseURL = (env as typeof env & { BETTER_AUTH_URL: string }).BETTER_AUTH_URL;
const resource = `${baseURL}/mcp`;

const db = drizzle(env.AUTH_DB, { schema });

export const auth = betterAuth({
  database: drizzleAdapter(db, {
    provider: "sqlite",
    schema
  }),

  baseURL,

  secret: (env as typeof env & {
    BETTER_AUTH_SECRET: string;
  }).BETTER_AUTH_SECRET,

  trustedOrigins: [baseURL],

  emailAndPassword: {
    enabled: true,
    requireEmailVerification: false
  },

  advanced: {
    ipAddress: {
      ipAddressHeaders: ["cf-connecting-ip"]
    }
  },

  plugins: [
    jwt({
      disableSettingJwtHeader: true
    }),

    organization({
      allowUserToCreateOrganization: false,
      organizationLimit: 1,

      // Every tool handler trusts `resolveTenant` to return exactly one,
      // unambiguous company per user (see tenant.ts). `organizationLimit`
      // above only caps how many companies a user can *create*, which is
      // already 0 since creation is disabled — it does nothing to stop a
      // second company's admin from adding or inviting a user who already
      // has their own personal company. Without this guard, that would
      // leave a user with two membership rows and make which company (and
      // which role) their requests resolve to a matter of row order rather
      // than anything verified. These hooks close that off at creation
      // time instead of trying to disambiguate it later.
      organizationHooks: {
        beforeAddMember: async ({ member }) => {
          if (await hasExistingMembership(member.userId)) {
            throw new APIError("FORBIDDEN", {
              message: "This user already belongs to a company."
            });
          }
        },

        beforeAcceptInvitation: async ({ user }) => {
          if (await hasExistingMembership(user.id)) {
            throw new APIError("FORBIDDEN", {
              message: "This user already belongs to a company."
            });
          }
        }
      }
    }),

    mcp({
      loginPage: "/sign-in",
      consentPage: "/consent",
      resource,
      scopes: ["openid", "profile", "email", "mcp:tools"],
      // CIMD (configured below) is the preferred client-registration method
      // for MCP 2026-07-28 clients. Dynamic Client Registration stays enabled
      // only as the fallback the spec still allows for older clients that
      // don't support CIMD. A client doing DCR has no session yet — that's
      // the point, it's registering itself before any user signs in — so
      // this also has to allow unauthenticated registration, or the
      // fallback is unreachable for exactly the clients that need it.
      allowDynamicClientRegistration: true,
      allowUnauthenticatedClientRegistration: true
    }),

    cimd({
      fetchClientMetadataResource,
      metadataProfile: "mcp-2026-07-28"
    })
  ],

  databaseHooks: {
    user: {
      create: {
        after: async (user) => {
          const organizationId = crypto.randomUUID();
          const memberId = crypto.randomUUID();
          const now = Date.now();

          await env.AUTH_DB.batch([
            env.AUTH_DB.prepare(`
              INSERT INTO organization (
                id,
                name,
                slug,
                created_at
              )
              VALUES (?, ?, ?, ?)
            `).bind(
              organizationId,
              `${user.name}'s Company`,
              `personal-${user.id}`,
              now
            ),

            env.AUTH_DB.prepare(`
              INSERT INTO member (
                id,
                organization_id,
                user_id,
                role,
                created_at
              )
              VALUES (?, ?, ?, ?, ?)
            `).bind(
              memberId,
              organizationId,
              user.id,
              "admin",
              now
            )
          ]);
        }
      }
    }
  }
});

export { resource };
