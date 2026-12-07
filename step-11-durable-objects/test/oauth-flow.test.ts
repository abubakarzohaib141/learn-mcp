
import { describe, expect, it, vi } from "vitest";
import { SELF } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { consentUrl } from "./setup/oauth-picker";
import worker from "../src/index";

async function companyForEmail(email: string) {
  const membership = await env.AUTH_DB.prepare(
    'SELECT m.organization_id FROM member m JOIN "user" u ON u.id = m.user_id WHERE u.email = ?'
  ).bind(email).first<{ organization_id: string }>();
  expect(membership).not.toBeNull();
  return membership!.organization_id;
}

function base64url(bytes: ArrayBuffer | Uint8Array): string {
  const array = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = "";
  for (const byte of array) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function pkcePair() {
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = base64url(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))
  );
  return { verifier, challenge };
}

function cookieHeader(response: Response): string {
  const cookies = response.headers.getSetCookie
    ? response.headers.getSetCookie()
    : [response.headers.get("set-cookie") ?? ""];

  return cookies
    .filter(Boolean)
    .map((cookie) => cookie.split(";")[0])
    .join("; ");
}

describe("OAuth authorization_code flow end-to-end", () => {
  it("starts repeated ChatGPT metadata-based grants without sharing the lookup between requests", async () => {
    const metadataUrl = "https://chatgpt.com/oauth/client.json";
    const callback = "https://chatgpt.com/connector_platform_oauth_redirect";
    const metadataFetch = vi.spyOn(globalThis, "fetch").mockImplementation(async input => {
      expect(String(input)).toBe(metadataUrl);
      return Response.json({
        client_id: metadataUrl,
        client_name: "ChatGPT",
        redirect_uris: [callback],
        grant_types: ["authorization_code"],
        response_types: ["code"],
        token_endpoint_auth_method: "none"
      }, { headers: { "cache-control": "max-age=300" } });
    });
    try {
      for (let attempt = 0; attempt < 2; attempt++) {
        const { challenge } = await pkcePair();
        const params = new URLSearchParams({
          response_type: "code", client_id: metadataUrl, redirect_uri: callback,
          scope: "mcp:tools", resource: "http://localhost:8787/mcp",
          code_challenge: challenge, code_challenge_method: "S256", state: crypto.randomUUID()
        });
        const result = await worker.fetch(new Request(`http://localhost:8787/api/auth/oauth2/authorize?${params}`, {
          headers: { accept: "application/json" }
        }));
        expect(result.status, await result.clone().text()).toBe(200);
        const body = await result.json<{ url: string }>();
        expect(new URL(body.url, "http://localhost:8787").pathname).toBe("/sign-in");
      }
      expect(metadataFetch).toHaveBeenCalledTimes(2);
    } finally {
      metadataFetch.mockRestore();
    }
  });

  it("completes sign-in, consent, and issues an authorization code and access token", async () => {
    const redirectUri = "https://client.example.com/callback";

    // 1. Register a public client via Dynamic Client Registration (the
    // fallback this server keeps enabled behind CIMD).
    const registerResponse = await SELF.fetch("http://localhost:8787/api/auth/oauth2/register", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        redirect_uris: [redirectUri],
        token_endpoint_auth_method: "none",
        grant_types: ["authorization_code"],
        response_types: ["code"],
        client_name: "Test Client"
      })
    });
    expect(registerResponse.status).toBe(201);
    const client = await registerResponse.json() as { client_id: string };
    expect(client.client_id).toBeTruthy();

    // 2. Sign up a fresh user (this also provisions their personal company
    // via the user.create.after database hook).
    const email = `${crypto.randomUUID()}@example.com`;
    const password = "correct-horse-battery-staple";
    const signUpResponse = await SELF.fetch("http://localhost:8787/api/auth/sign-up/email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Test User", email, password })
    });
    expect(signUpResponse.status).toBe(200);
    const withPostgres = (env as typeof env & { TEST_SALES_POSTGRES?: boolean }).TEST_SALES_POSTGRES;
    if (withPostgres) {
      await env.AUTH_DB.batch([
        env.AUTH_DB.prepare("INSERT INTO organization (id, name, slug, created_at) VALUES (?, ?, ?, ?)")
          .bind("step06-company-a", "Step 06 fixture", "step06-fixture", Date.now()),
        env.AUTH_DB.prepare('UPDATE member SET organization_id = ? WHERE user_id = (SELECT id FROM "user" WHERE email = ?)')
          .bind("step06-company-a", email)
      ]);
    }

    // 3. Start the authorization request with no session: expect a redirect
    // to our /sign-in page carrying Better Auth's signed continuation query.
    const { verifier, challenge } = await pkcePair();
    const state = crypto.randomUUID();
    const authorizeParams = new URLSearchParams({
      response_type: "code",
      client_id: client.client_id,
      redirect_uri: redirectUri,
      scope: "openid profile email mcp:tools",
      resource: "http://localhost:8787/mcp",
      code_challenge: challenge,
      code_challenge_method: "S256",
      state
    });

    const firstAuthorize = await SELF.fetch(
      `http://localhost:8787/api/auth/oauth2/authorize?${authorizeParams}`,
      { redirect: "manual" }
    );
    expect([302, 303]).toContain(firstAuthorize.status);
    const signInLocation = new URL(
      firstAuthorize.headers.get("location")!,
      "http://localhost:8787"
    );
    expect(signInLocation.pathname).toBe("/sign-in");

    // 4. Our /sign-in page is reachable (not a 404) and renders a real form.
    const signInPageResponse = await SELF.fetch(signInLocation);
    expect(signInPageResponse.status).toBe(200);
    expect(await signInPageResponse.text()).toContain("sign-in-form");

    // 5. Sign in with the credentials from step 2 (what the page's own
    // script does), capturing the session cookie.
    const signInResponse = await SELF.fetch("http://localhost:8787/api/auth/sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password })
    });
    expect(signInResponse.status).toBe(200);
    const sessionCookie = cookieHeader(signInResponse);
    expect(sessionCookie).toBeTruthy();

    // 6. Resume the authorization request with the session cookie, exactly
    // as the sign-in page's script does.
    const secondAuthorize = await SELF.fetch(
      `http://localhost:8787/api/auth/oauth2/authorize${signInLocation.search}`,
      { redirect: "manual", headers: { cookie: sessionCookie } }
    );
    expect([302, 303]).toContain(secondAuthorize.status);
    const pickerLocation = new URL(
      secondAuthorize.headers.get("location")!,
      "http://localhost:8787"
    );
    const consentLocation = await consentUrl(pickerLocation, sessionCookie, await companyForEmail(email));

    // 7. Our /consent page is reachable and renders the requested scopes.
    const consentPageResponse = await SELF.fetch(consentLocation, {
      headers: { cookie: sessionCookie }
    });
    expect(consentPageResponse.status).toBe(200);
    const consentHtml = await consentPageResponse.text();
    expect(consentHtml).toContain("scope-list");

    // 8. Approve consent, exactly as the consent page's script does.
    const consentResponse = await SELF.fetch("http://localhost:8787/api/auth/oauth2/consent", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        cookie: sessionCookie,
        // A real browser sends Origin automatically on same-origin fetch
        // POSTs; Better Auth's session-authenticated endpoints check it
        // against trustedOrigins as CSRF protection.
        origin: "http://localhost:8787"
      },
      body: JSON.stringify({
        accept: true,
        oauth_query: consentLocation.search.slice(1)
      })
    });
    expect(consentResponse.status).toBe(200);
    const consentBody = await consentResponse.json() as { redirect: boolean; url: string };
    expect(consentBody.redirect).toBe(true);

    const finalRedirect = new URL(consentBody.url);
    expect(finalRedirect.origin + finalRedirect.pathname).toBe(redirectUri);
    const code = finalRedirect.searchParams.get("code");
    expect(code).toBeTruthy();
    expect(finalRedirect.searchParams.get("state")).toBe(state);

    // 9. The authorization code actually redeems for an access token (the
    // full point of completing the flow).
    const tokenResponse = await SELF.fetch("http://localhost:8787/api/auth/oauth2/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code: code!,
        redirect_uri: redirectUri,
        client_id: client.client_id,
        code_verifier: verifier
      })
    });
    expect(tokenResponse.status).toBe(200);
    const tokenBody = await tokenResponse.json() as { access_token: string; token_type: string };
    expect(tokenBody.access_token).toBeTruthy();
    expect(tokenBody.token_type.toLowerCase()).toBe("bearer");

    // 10. The fresh token authorizes a successful modern MCP request.
    const mcpRequest: RequestInit = {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${tokenBody.access_token}`,
        host: "localhost:8787",
        accept: "application/json, text/event-stream",
        "mcp-method": "tools/list",
        "mcp-protocol-version": "2026-07-28"
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/list",
        params: {
          _meta: {
            "io.modelcontextprotocol/protocolVersion": "2026-07-28",
            "io.modelcontextprotocol/clientCapabilities": {}
          }
        }
      })
    };
    const mcpResponse = await SELF.fetch("http://localhost:8787/mcp", mcpRequest);
    expect(mcpResponse.status, await mcpResponse.clone().text()).toBe(200);
    expect(mcpResponse.headers.get("www-authenticate")).toBeNull();
    expect(await mcpResponse.json()).toMatchObject({
      result: { tools: expect.arrayContaining([
        expect.objectContaining({ name: "describe_schema" }),
        expect.objectContaining({ name: "answer_business_question" }),
        expect.objectContaining({ name: "compare_designs" }),
        expect.objectContaining({ name: "list_orders" }),
        expect.objectContaining({ name: "get_sales_summary" }),
        expect.objectContaining({ name: "create_order" })
      ]) }
    });

    if (withPostgres) {
      const call = async (name: string, args: Record<string, unknown>) => {
        const salesResponse = await SELF.fetch("http://localhost:8787/mcp", {
          ...mcpRequest,
          headers: { ...mcpRequest.headers, "mcp-method": "tools/call", "mcp-name": name },
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 2,
            method: "tools/call",
            params: {
              name,
              arguments: args,
              _meta: {
                "io.modelcontextprotocol/protocolVersion": "2026-07-28",
                "io.modelcontextprotocol/clientCapabilities": {}
              }
            }
          })
        });
        expect(salesResponse.status).toBe(200);
        const { result } = await salesResponse.json() as {
          result: { content: { type: string; text: string }[]; structuredContent: unknown };
        };
        const [textContent] = result.content;
        expect(textContent.type).toBe("text");
        expect(JSON.parse(textContent.text.slice(textContent.text.indexOf("\n") + 1)))
          .toEqual(result.structuredContent);
        return result.structuredContent;
      };

      expect(await call("describe_schema", {})).toMatchObject({
        schema: "sales", tables: expect.arrayContaining([expect.objectContaining({ table_name: "orders" })])
      });
      const input = { customer_id: 1, sold_on: "2027-01-01", request_id: crypto.randomUUID(), items: [{ product_id: 1, quantity: 2 }] };
      expect(await call("create_order", input)).toMatchObject({ total: "9.00", reused: false });
      expect(await call("create_order", input)).toMatchObject({ total: "9.00", reused: true });
      expect(await call("list_orders", { from: "2027-01-01", limit: 5 })).toMatchObject({
        orders: [{ sold_on: "2027-01-01", customer_id: 1, total: "9.00" }], next_cursor: null
      });
      expect(await call("get_sales_summary", { group_by: "month", month: "2027-01" })).toMatchObject({
        rows: [{ month: "2027-01", revenue: "9.00" }]
      });
    }

    // This isolated D1 fixture removes the membership while the token is valid.
    const removed = await env.AUTH_DB.prepare(
      'DELETE FROM member WHERE user_id = (SELECT id FROM "user" WHERE email = ?)'
    ).bind(email).run();
    expect(removed.meta.changes).toBe(1);
    const afterRemoval = await SELF.fetch("http://localhost:8787/mcp", mcpRequest);
    expect(afterRemoval.status).toBe(403);
  });

  it("denies consent and redirects back without an authorization code", async () => {
    const redirectUri = "https://client.example.com/callback";

    const registerResponse = await SELF.fetch("http://localhost:8787/api/auth/oauth2/register", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        redirect_uris: [redirectUri],
        token_endpoint_auth_method: "none",
        grant_types: ["authorization_code"],
        response_types: ["code"]
      })
    });
    const client = await registerResponse.json() as { client_id: string };

    const email = `${crypto.randomUUID()}@example.com`;
    const password = "correct-horse-battery-staple";
    await SELF.fetch("http://localhost:8787/api/auth/sign-up/email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Test User", email, password })
    });

    const signInResponse = await SELF.fetch("http://localhost:8787/api/auth/sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password })
    });
    const sessionCookie = cookieHeader(signInResponse);

    const { challenge } = await pkcePair();
    const authorizeParams = new URLSearchParams({
      response_type: "code",
      client_id: client.client_id,
      redirect_uri: redirectUri,
      scope: "openid profile email mcp:tools",
      code_challenge: challenge,
      code_challenge_method: "S256",
      state: crypto.randomUUID()
    });

    const authorize = await SELF.fetch(
      `http://localhost:8787/api/auth/oauth2/authorize?${authorizeParams}`,
      { redirect: "manual", headers: { cookie: sessionCookie } }
    );
    const pickerLocation = new URL(authorize.headers.get("location")!, "http://localhost:8787");
    const consentLocation = await consentUrl(pickerLocation, sessionCookie, await companyForEmail(email));

    const consentResponse = await SELF.fetch("http://localhost:8787/api/auth/oauth2/consent", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        cookie: sessionCookie,
        origin: "http://localhost:8787"
      },
      body: JSON.stringify({
        accept: false,
        oauth_query: consentLocation.search.slice(1)
      })
    });
    expect(consentResponse.status).toBe(200);
    const consentBody = await consentResponse.json() as { redirect: boolean; url: string };

    const finalRedirect = new URL(consentBody.url);
    expect(finalRedirect.searchParams.get("code")).toBeNull();
    expect(finalRedirect.searchParams.get("error")).toBeTruthy();
  });
});
