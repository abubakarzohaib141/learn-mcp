
import { describe, expect, it } from "vitest";
import { SELF } from "cloudflare:test";

describe("Worker routing", () => {
  it("returns 200 with the expected text on the root path", async () => {
    const response = await SELF.fetch("https://example.com/");
    expect(response.status).toBe(200);
    expect(await response.text()).toContain("Learn MCP Step 21");
  });

  it("returns 404 for an unknown path", async () => {
    const response = await SELF.fetch("https://example.com/does-not-exist");
    expect(response.status).toBe(404);
  });

  it("rejects an unauthenticated /mcp request with 401 and a WWW-Authenticate challenge", async () => {
    const response = await SELF.fetch("https://example.com/mcp");
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toBeTruthy();
  });

  it("serves the OAuth protected-resource metadata at the RFC 9728 well-known path", async () => {
    const response = await SELF.fetch(
      "https://example.com/.well-known/oauth-protected-resource/mcp"
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toHaveProperty("resource");
    expect(body).toHaveProperty("authorization_servers");
  });

  it("serves the OAuth authorization-server metadata at the RFC 8414 well-known path", async () => {
    // Better Auth's issuer defaults to baseURL + basePath ("/api/auth"), so
    // RFC 8414's path-insertion convention places the document here, not at
    // the bare /.well-known/oauth-authorization-server.
    const response = await SELF.fetch(
      "https://example.com/.well-known/oauth-authorization-server/api/auth"
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toHaveProperty("issuer");
    expect(body).toHaveProperty("authorization_endpoint");
    expect(body).toHaveProperty("token_endpoint");
  });

  it("answers a CORS preflight request for /mcp", async () => {
    const response = await SELF.fetch("https://example.com/mcp", {
      method: "OPTIONS",
      headers: { "Access-Control-Request-Headers": "authorization, content-type" }
    });
    expect(response.status).toBe(204);
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
    expect(response.headers.get("access-control-allow-headers")).toBe(
      "authorization, content-type"
    );
  });

  it("adds a CORS header to the actual /mcp response so browser-based clients can read it", async () => {
    const response = await SELF.fetch("https://example.com/mcp");
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
  });

  it("adds a CORS header to well-known discovery responses", async () => {
    const response = await SELF.fetch(
      "https://example.com/.well-known/oauth-protected-resource/mcp"
    );
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
  });
});

