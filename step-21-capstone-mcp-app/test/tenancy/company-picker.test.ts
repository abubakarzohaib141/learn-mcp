import { env } from "cloudflare:workers";
import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { chooseCompany, consentUrl, testOrigin } from "../setup/oauth-picker";
import { routeShared, routeEnterprise, sharedCustomer, enterpriseCustomer } from "../setup/routing-fixtures";
import { question } from "../../src/sales";

const callback = "https://stockroom-client.example/callback";
const resource = testOrigin + "/mcp";

function jsonPost(path: string, body: Record<string, unknown>, cookie?: string) {
  return SELF.fetch(testOrigin + path, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: testOrigin,
      ...(cookie ? { cookie } : {})
    },
    body: JSON.stringify(body)
  });
}

async function authorize(clientId: string, cookie: string) {
  const verifier = crypto.randomUUID().replaceAll("-", "") + crypto.randomUUID().replaceAll("-", "");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  const challenge = Buffer.from(digest).toString("base64url");
  const state = crypto.randomUUID();
  const query = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: callback,
    scope: "openid offline_access mcp:tools",
    resource,
    code_challenge: challenge,
    code_challenge_method: "S256",
    state,
    prompt: "consent"
  });
  const response = await SELF.fetch(testOrigin + "/api/auth/oauth2/authorize?" + query, {
    headers: { cookie },
    redirect: "manual"
  });
  expect(response.status).toBe(302);
  const picker = new URL(response.headers.get("location")!, testOrigin);
  expect(picker.pathname).toBe("/choose-company");
  return { picker, verifier, state };
}

type Token = { access_token: string; refresh_token: string };

function exchange(params: Record<string, string>) {
  return SELF.fetch(testOrigin + "/api/auth/oauth2/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params)
  });
}

async function finish(clientId: string, cookie: string, consent: URL, flow: Awaited<ReturnType<typeof authorize>>) {
  const approved = await jsonPost("/api/auth/oauth2/consent", {
    accept: true,
    oauth_query: consent.search.slice(1)
  }, cookie);
  expect(approved.status, await approved.clone().text()).toBe(200);
  const redirect = new URL((await approved.json() as { url: string }).url);
  expect(redirect.origin + redirect.pathname).toBe(callback);
  expect(redirect.searchParams.get("state")).toBe(flow.state);
  const code = redirect.searchParams.get("code");
  expect(code).toBeTruthy();

  const response = await exchange({
    grant_type: "authorization_code",
    client_id: clientId,
    redirect_uri: callback,
    code: code!,
    code_verifier: flow.verifier
  });
  expect(response.status).toBe(200);
  const token = await response.json() as Token;
  expect(token.refresh_token).toBeTruthy();
  return token;
}

function claims(token: Token) {
  return JSON.parse(Buffer.from(token.access_token.split(".")[1], "base64url").toString("utf8"));
}

function mcp(token: Token, attemptedCompany: string, tool?: string, args = {},
  method = tool ? "tools/call" : "tools/list", namedMethod?: string) {
  return SELF.fetch(resource, {
    method: "POST",
    headers: {
      authorization: `Bearer ${token.access_token}`,
      "x-stockroom-company": attemptedCompany,
      "content-type": "application/json",
      host: "localhost:8787",
      accept: "application/json, text/event-stream",
      "mcp-method": method,
      ...(tool || namedMethod ? { "mcp-name": tool ?? namedMethod! } : {}),
      "mcp-protocol-version": "2026-07-28"
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method,
      params: {
        ...(tool ? { name: tool, arguments: args } : {}),
        ...(!tool ? args : {}),
        _meta: {
          "io.modelcontextprotocol/protocolVersion": "2026-07-28",
          "io.modelcontextprotocol/clientCapabilities": {}
        }
      }
    })
  });
}

async function callTool(token: Token, other: string, name: string, args = {}) {
  const response = await mcp(token, other, name, args);
  expect(response.status, await response.clone().text()).toBe(200);
  return await response.json() as {
    result?: { structuredContent?: Record<string, unknown>; isError?: boolean; content: { text: string }[] };
    error?: { code: number };
  };
}

function confirmationFrom(result: { content: { text: string }[] } | undefined) {
  const state = result?.content[0]?.text.match(/confirmation\.state=(\S+), confirmation\.word/)?.[1];
  expect(state).toBeTruthy();
  return { state, word: "CONFIRM" };
}

async function expectOrders(token: Token, spoofedCompany: string, expectedCustomer: string) {
  const response = await mcp(token, spoofedCompany, "list_orders", { limit: 5, customer_id: 1 });
  expect(response.status, await response.clone().text()).toBe(200);
  expect(await response.json()).toMatchObject({
    result: { structuredContent: { orders: [{ order_id: 1, customer_name: expectedCustomer, total: "7.00" }] } }
  });
}

describe("Company selection in an OAuth connection", () => {
  it("pins two concurrent grants for one browser user to different companies", async () => {
    const registration = await jsonPost("/api/auth/oauth2/register", {
      redirect_uris: [callback],
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"]
    });
    expect(registration.status).toBe(201);
    const { client_id: clientId } = await registration.json() as { client_id: string };

    const email = `${crypto.randomUUID()}@example.com`;
    const signup = await jsonPost("/api/auth/sign-up/email", {
      name: "Two-company tester",
      email,
      password: "local-test-password"
    });
    expect(signup.status).toBe(200);
    const cookie = signup.headers.getSetCookie().map(entry => entry.split(";")[0]).join("; ");
    expect(cookie).toBeTruthy();
    const person = await env.AUTH_DB.prepare(`
      SELECT u.id, m.organization_id AS first FROM "user" u JOIN member m ON m.user_id = u.id
      WHERE u.email = ?
    `).bind(email).first<{ id: string; first: string }>();
    expect(person).not.toBeNull();

    const verifyRouting = (env as typeof env & { TEST_TENANT_ROUTING?: boolean }).TEST_TENANT_ROUTING;
    const first = verifyRouting ? routeShared : person!.first;
    const second = verifyRouting ? routeEnterprise : crypto.randomUUID();
    const other = crypto.randomUUID();
    await env.AUTH_DB.batch([
      env.AUTH_DB.prepare("INSERT INTO organization (id, name, slug, created_at) VALUES (?, ?, ?, ?)")
        .bind(second, "Second Stockroom", second, Date.now()),
      env.AUTH_DB.prepare("INSERT INTO organization (id, name, slug, created_at) VALUES (?, ?, ?, ?)")
        .bind(other, "Outside Stockroom", other, Date.now()),
      env.AUTH_DB.prepare("INSERT INTO member (id, organization_id, user_id, role, created_at) VALUES (?, ?, ?, ?, ?)")
        .bind(crypto.randomUUID(), second, person!.id, "member", Date.now()),
      env.AUTH_DB.prepare(
        "UPDATE tenants SET tier = 'enterprise', database_binding = 'HYPERDRIVE_ENTERPRISE' WHERE org_id = ?"
      ).bind(second)
    ]);
    if (verifyRouting) {
      await env.AUTH_DB.batch([
        env.AUTH_DB.prepare("INSERT INTO organization (id, name, slug, created_at) VALUES (?, ?, ?, ?)")
          .bind(first, "Shared Stockroom", first, Date.now()),
        env.AUTH_DB.prepare("UPDATE member SET organization_id = ? WHERE organization_id = ? AND user_id = ?")
          .bind(first, person!.first, person!.id)
      ]);
    }

    const flowA = await authorize(clientId, cookie);
    const flowB = await authorize(clientId, cookie);
    const picker = await SELF.fetch(flowA.picker, { headers: { cookie } });
    expect(picker.status).toBe(200);
    const html = await picker.text();
    expect(html).toContain(first);
    expect(html).toContain("Second Stockroom");
    expect(html).not.toContain("Outside Stockroom");

    expect((await chooseCompany(flowA.picker, cookie, other)).status).toBe(403);
    expect((await chooseCompany(flowA.picker, cookie, first, "https://other.example")).status).toBe(403);
    const tampered = new URL(flowA.picker);
    tampered.searchParams.set("state", "tampered");
    expect((await chooseCompany(tampered, cookie, first)).status).toBe(400);

    const consentA = await consentUrl(flowA.picker, cookie, first);
    const consentB = await consentUrl(flowB.picker, cookie, second);
    expect((await chooseCompany(flowA.picker, cookie, second)).status).toBe(409);

    // Finish in reverse order to prove a second browser tab cannot alter the first flow.
    const tokenB = await finish(clientId, cookie, consentB, flowB);
    const tokenA = await finish(clientId, cookie, consentA, flowA);
    expect(claims(tokenA)).toMatchObject({ sub: person!.id, org_id: first });
    expect(claims(tokenB)).toMatchObject({ sub: person!.id, org_id: second });
    expect((await mcp(tokenA, second)).status).toBe(200);
    expect((await mcp(tokenB, first)).status).toBe(200);

    const newOrder = {
      customer_id: 1, sold_on: "2026-11-04", request_id: crypto.randomUUID(),
      items: [{ product_id: 1, quantity: 1 }]
    };
    const tools = [
      ["describe_schema", {}],
      ["answer_business_question", { question: "monthly_revenue" }],
      ["compare_designs", { question: "monthly_revenue" }],
      ["list_orders", { limit: 5 }],
      ["get_sales_summary", { group_by: "month" }],
      ["create_order", newOrder],
      ["open_order_form", {}],
      ["list_my_companies", {}],
      ["get_company_settings", {}],
      ["update_company_playbook", { monthly_target_usd: 1000, product_terms: [], sign_off_steps: [] }],
      ["search_sales_policy", { query: "returns" }],
      ["find_products", { query: "insulated tote" }],
      ["add_policy_document", { document: "Returns", content: "1. Keep the receipt." }],
      ["update_company_settings", { currency: "USD", fiscal_year_start_month: 1, sales_threshold: "0" }],
      ["invite_member", { email: "outside@example.com" }],
      ["remove_member", { email: "outside@example.com" }]
    ] as const;
    for (const [name, args] of tools) {
      for (const extra of [{ org_id: second }, { user_id: person!.id }]) {
        const invalid = await callTool(tokenA, second, name, { ...args, ...extra });
        expect(invalid.error || invalid.result?.isError, name).toBeTruthy();
      }
    }
    const toolsWithApps = await mcp(tokenA, second);
    expect(await toolsWithApps.json()).toMatchObject({ result: { tools: expect.arrayContaining([
      expect.objectContaining({ name: "list_orders", _meta: {
        ui: { resourceUri: "ui://stockroom/orders.html" },
        "ui/resourceUri": "ui://stockroom/orders.html"
      } })
    ]) } });
    const resources = await mcp(tokenA, second, undefined, {}, "resources/list");
    expect(await resources.json()).toMatchObject({ result: { resources: expect.arrayContaining([
      expect.objectContaining({ uri: "ui://stockroom/orders.html" }),
      expect.objectContaining({ uri: "ui://stockroom/sales.html" }),
      expect.objectContaining({ uri: "ui://stockroom/order-form-v2.html" })
    ]) } });
    const widget = "ui://stockroom/order-form-v2.html";
    const rendered = await mcp(tokenA, second, undefined, { uri: widget }, "resources/read", widget);
    expect(await rendered.json()).toMatchObject({ result: { contents: [
      expect.objectContaining({ uri: widget, mimeType: "text/html;profile=mcp-app",
        text: expect.stringContaining('data-view="orderForm"') })
    ] } });
    const legacy = `note://${second}/1`;
    const missing = await mcp(tokenA, second, undefined, { uri: legacy }, "resources/read", legacy);
    expect(await missing.json()).toHaveProperty("error");
    const sharedSkill = "skill://stockroom/monthly-sales-review/SKILL.md";
    const firstPlaybook = `skill://stockroom/${first}/company-playbook/SKILL.md`;
    const secondPlaybook = `skill://stockroom/${second}/company-playbook/SKILL.md`;
    async function skillRpc(token: Token, method: string, uri?: string) {
      const response = await mcp(token, token === tokenA ? second : first, undefined,
        uri ? { uri } : {}, method, method === "resources/read" ? uri : undefined);
      return await response.json();
    }
    for (const [token, foreign] of [[tokenA, secondPlaybook], [tokenB, firstPlaybook]] as const) {
      expect(await skillRpc(token, "skills/get", sharedSkill)).toMatchObject({
        result: { skill: { uri: sharedSkill }, cacheScope: "private" }
      });
      expect(await skillRpc(token, "skills/get", foreign)).toHaveProperty("error");
      expect(await skillRpc(token, "resources/read", foreign)).toHaveProperty("error");
    }
    if (verifyRouting) {
      const before = await skillRpc(tokenA, "skills/get", firstPlaybook);
      expect(before).toMatchObject({ result: { cacheScope: "private", skill: { uri: firstPlaybook } } });
      const playbook = {
        monthly_target_usd: 16235, product_terms: ["Shared-only reference term"], sign_off_steps: ["Sales lead review"]
      };
      const pending = await callTool(tokenA, second, "update_company_playbook", playbook);
      const updated = await callTool(tokenA, second, "update_company_playbook", { ...playbook, confirmation: confirmationFrom(pending.result) });
      expect(updated.result?.structuredContent).toEqual({ updated: true });
      const after = await skillRpc(tokenA, "skills/get", firstPlaybook);
      expect(after).toMatchObject({ result: { cacheScope: "private", skill: { uri: firstPlaybook } } });
      expect(after).not.toEqual(before);
      for (const [token, own, foreign] of [[tokenA, firstPlaybook, secondPlaybook], [tokenB, secondPlaybook, firstPlaybook]] as const) {
        const list = await skillRpc(token, "skills/list");
        expect(list).toMatchObject({ result: { cacheScope: "private", skills: [{ uri: sharedSkill }, { uri: own }] } });
        expect(JSON.stringify(list)).not.toContain(foreign);
        const content = await skillRpc(token, "resources/read", own);
        expect(content).toMatchObject({ result: { cacheScope: "private", contents: [{ uri: own }] } });
        if (token === tokenA) expect(JSON.stringify(content)).toContain("Shared-only reference term");
        else expect(JSON.stringify(content)).not.toContain("Shared-only reference term");
      }
    }
    for (const [method, args, name] of [
      ["prompts/list", {}, undefined],
      ["prompts/get", { name: "summarize_notes", arguments: { org_id: second } }, "summarize_notes"]
    ] as const) {
      const response = await mcp(tokenA, second, undefined, args, method, name);
      const payload = await response.json();
      expect(payload, method).toMatchObject({ error: { code: -32601 } });
    }

    if (verifyRouting) {
      await expectOrders(tokenA, second, sharedCustomer);
      await expectOrders(tokenB, first, enterpriseCustomer);
      for (const [token, otherOrg, ownCustomer, otherCustomer, ownId, otherId] of [
        [tokenA, second, sharedCustomer, enterpriseCustomer, 701, 702],
        [tokenB, first, enterpriseCustomer, sharedCustomer, 702, 701]
      ] as const) {
        async function data(name: string, args = {}) {
          const call = await callTool(token, otherOrg, name, args);
          expect(call.result?.structuredContent, JSON.stringify(call)).toBeDefined();
          expect(JSON.stringify(call)).not.toContain(otherCustomer);
          expect(JSON.stringify(call)).not.toContain("Wrong Database");
          return call.result!.structuredContent!;
        }
        expect(await data("describe_schema")).toHaveProperty("tables");
        for (const name of question.options) {
          expect(await data("answer_business_question", { question: name })).toHaveProperty("rows");
        }
        for (const name of ["monthly_revenue", "revenue_by_city"]) {
          expect(await data("compare_designs", { question: name })).toHaveProperty("normalized");
        }
        expect(await data("get_sales_summary", { group_by: "customer" })).toHaveProperty("rows");
        expect((await data("list_orders", { customer_id: otherId })).orders).toEqual([]);
        const boundary = Buffer.from(JSON.stringify(["2026-12-31", otherId])).toString("base64url");
        const guessed = await data("list_orders", { cursor: boundary });
        expect(guessed.orders).not.toContainEqual(expect.objectContaining({ order_id: otherId }));
        const blocked = await callTool(token, otherOrg, "create_order", { ...newOrder, customer_id: otherId });
        expect(blocked.result?.isError).toBe(true);
        expect(await data("create_order", { ...newOrder, customer_id: ownId })).toHaveProperty("order_id");
      }
    }

    // Refresh must keep the original grant's company, even without browser selection rows.
    await env.AUTH_DB.prepare("DELETE FROM oauth_company_selection WHERE org_id IN (?, ?)")
      .bind(first, second).run();
    const refreshed = await exchange({
      grant_type: "refresh_token",
      client_id: clientId,
      refresh_token: tokenA.refresh_token,
      resource
    });
    expect(refreshed.status).toBe(200);
    const refreshedA = await refreshed.json() as Token;
    expect(claims(refreshedA)).toMatchObject({ org_id: first });

    await env.AUTH_DB.prepare("UPDATE member SET role = 'member' WHERE user_id = ? AND organization_id = ?")
      .bind(person!.id, first).run();
    const demoted = await callTool(refreshedA, second, "invite_member", { email: "after-demotion@example.com" });
    expect(demoted.result?.isError).toBe(true);
    expect(demoted.result?.content[0].text).toContain("403 Forbidden");

    await env.AUTH_DB.prepare("DELETE FROM member WHERE user_id = ? AND organization_id = ?")
      .bind(person!.id, first).run();
    expect((await mcp(refreshedA, second)).status).toBe(403);
    expect((await mcp(tokenB, first)).status).toBe(200);
    const removedRefresh = await exchange({
      grant_type: "refresh_token",
      client_id: clientId,
      refresh_token: refreshedA.refresh_token,
      resource
    });
    expect(removedRefresh.status).toBe(403);
  }, 30_000);
});

describe("Company administration through OAuth", () => {
  it("lets admins manage membership and denies members on their existing token", async () => {
    const registration = await jsonPost("/api/auth/oauth2/register", {
      redirect_uris: [callback], token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"], response_types: ["code"]
    });
    expect(registration.status).toBe(201);
    const { client_id: clientId } = await registration.json() as { client_id: string };

    async function signUp(name: string) {
      const email = `${crypto.randomUUID()}@example.com`;
      const response = await jsonPost("/api/auth/sign-up/email", {
        name, email, password: "local-test-password"
      });
      expect(response.status).toBe(200);
      const cookie = response.headers.getSetCookie().map(entry => entry.split(";")[0]).join("; ");
      const membership = await env.AUTH_DB.prepare(
        'SELECT member.organization_id FROM member JOIN "user" ON "user".id = member.user_id WHERE "user".email = ?'
      ).bind(email).first<{ organization_id: string }>();
      return { cookie, email, orgId: membership!.organization_id };
    }

    const admin = await signUp("Admin Tester");
    const member = await signUp("Member Tester");
    async function connect(cookie: string, orgId: string) {
      const flow = await authorize(clientId, cookie);
      return finish(clientId, cookie, await consentUrl(flow.picker, cookie, orgId), flow);
    }
    const adminToken = await connect(admin.cookie, admin.orgId);

    async function call(token: Token, tool: string, args = {}) {
      const response = await mcp(token, member.orgId, tool, args);
      expect(response.status, await response.clone().text()).toBe(200);
      return (await response.json() as { result: {
        structuredContent?: Record<string, unknown>;
        isError?: boolean; content: { text: string }[];
      } }).result;
    }

    const invitation = await call(adminToken, "invite_member", { email: member.email });
    const link = String(invitation.structuredContent?.invitation_url);
    expect(new URL(link).pathname).toBe("/accept-invitation");
    expect((await call(adminToken, "invite_member", { email: member.email })).structuredContent)
      .toEqual(invitation.structuredContent);
    const accept = (cookie: string) => SELF.fetch(link, {
      method: "POST", headers: { origin: testOrigin, cookie }
    });
    expect((await accept(admin.cookie)).status).toBe(403);
    expect((await accept(member.cookie)).status).toBe(403);

    // Simulate completed verification, since the local Worker sends no mail.
    await env.AUTH_DB.prepare('UPDATE "user" SET email_verified = 1 WHERE email = ?').bind(member.email).run();
    expect((await SELF.fetch(link, { headers: { cookie: member.cookie } })).status).toBe(200);
    expect((await accept(member.cookie)).status).toBe(200);
    expect((await accept(member.cookie)).status).toBe(400);

    const memberToken = await connect(member.cookie, admin.orgId);
    expect((await call(memberToken, "list_my_companies")).structuredContent).toEqual({
      companies: [
        { name: "Admin Tester's Company", connected: true, role: "member" },
        { name: "Member Tester's Company", connected: false, role: "admin" }
      ]
    });

    const settings = { currency: "EUR", fiscal_year_start_month: 4, sales_threshold: "1250.00" };
    for (const [tool, args] of [
      ["update_company_settings", settings],
      ["update_company_playbook", { monthly_target_usd: 1000, product_terms: [], sign_off_steps: [] }],
      ["invite_member", { email: "someone@example.com" }],
      ["remove_member", { email: admin.email }]
    ] as const) {
      const denied = await call(memberToken, tool, args);
      expect(denied.isError).toBe(true);
      expect(denied.content[0].text).toContain("403 Forbidden");
    }

    if ((env as typeof env & { TEST_SALES_POSTGRES?: boolean }).TEST_SALES_POSTGRES) {
      expect((await call(memberToken, "get_company_settings")).structuredContent?.currency).toBe("USD");
      expect(await env.COMPANY_SETTINGS.get(`org:${admin.orgId}:settings`)).toBeTruthy();
      const pending = await call(adminToken, "update_company_settings", settings);
      expect((await call(adminToken, "update_company_settings", { ...settings, confirmation: confirmationFrom(pending) })).structuredContent).toEqual(settings);
      expect(await env.COMPANY_SETTINGS.get(`org:${admin.orgId}:settings`)).toBeNull();
      expect((await call(memberToken, "get_company_settings")).structuredContent).toEqual(settings);
      const personalToken = await connect(member.cookie, member.orgId);
      expect((await call(personalToken, "get_company_settings")).structuredContent?.currency).toBe("USD");
      const guessedKey = await callTool(personalToken, admin.orgId, "get_company_settings", {
        key: `org:${admin.orgId}:settings`
      });
      expect(guessedKey.error || guessedKey.result?.isError).toBeTruthy();
    }

    const pending = await call(adminToken, "remove_member", { email: member.email });
    expect(pending.isError).toBe(true);
    const confirmation = confirmationFrom(pending);
    expect((await call(adminToken, "remove_member", { email: "changed@example.com", confirmation })).isError).toBe(true);
    const personal = await connect(member.cookie, member.orgId);
    expect((await call(personal, "remove_member", { email: member.email, confirmation })).isError).toBe(true);
    expect((await call(adminToken, "remove_member", { email: member.email, confirmation })).structuredContent).toEqual({ removed: true });
    expect((await call(adminToken, "remove_member", { email: member.email, confirmation })).isError).toBe(true);
    expect((await mcp(memberToken, member.orgId)).status).toBe(403);
    expect((await mcp(await connect(member.cookie, member.orgId), admin.orgId)).status).toBe(200);
  });
});

