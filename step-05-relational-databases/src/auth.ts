
import { env } from "cloudflare:workers";
import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { organization, jwt } from "better-auth/plugins";
import { mcp } from "@better-auth/mcp";
import { cimd } from "@better-auth/cimd";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { drizzle } from "drizzle-orm/d1";

import { fetchClientMetadataResource } from "./cimd-transport";
import { companyForToken, hasExistingMembership } from "./tenant";
import * as schema from "./db/auth.schema";

const runtimeEnv = env as typeof env & {
  BETTER_AUTH_URL: string;
  BETTER_AUTH_SECRET: string;
};

const baseURL = runtimeEnv.BETTER_AUTH_URL;
const resource = `${baseURL.replace(/\/api\/auth\/?$/, "")}/mcp`;

const trustedOrigin = new URL(baseURL).origin;

const db = drizzle(env.AUTH_DB, { schema });

export const auth = betterAuth({
  database: drizzleAdapter(db, {
    provider: "sqlite",
    schema
  }),

  baseURL,
  secret: runtimeEnv.BETTER_AUTH_SECRET,

  trustedOrigins: [trustedOrigin],

  emailAndPassword: {
    enabled: true,
    requireEmailVerification: false,
    minPasswordLength: 8,
    maxPasswordLength: 128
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
      customAccessTokenClaims: async ({ user }) => {
        const organizationId = user ? await companyForToken(user.id) : undefined;
        return organizationId ? { org_id: organizationId } : {};
      },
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
                id, name, slug, created_at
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
                id, organization_id, user_id, role, created_at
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
