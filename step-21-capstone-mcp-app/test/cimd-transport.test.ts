
import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import { env } from "cloudflare:workers";

import { fetchClientMetadataResource, getSidecarConfig } from "../src/cimd-transport";

const VALID_SECRET = "test-secret-at-least-32-characters-long-xxxx";

// Wrangler generates a literal-string type for each `vars` entry from its
// configured default (e.g. CIMD_SIDECAR_URL: "http://localhost:8080"), so a
// test overriding it with a different literal needs a wider type than
// `typeof env` alone provides.
function overrideSidecarEnv(
  overrides: Partial<{ CIMD_SIDECAR_URL: string; CIMD_SIDECAR_HMAC_SECRET: string }>
): Parameters<typeof getSidecarConfig>[0] {
  return { ...env, ...overrides } as Parameters<typeof getSidecarConfig>[0];
}

describe("cimd-transport", () => {
  const originalFetch = globalThis.fetch;
  const sidecarEnv = env as unknown as {
    CIMD_SIDECAR_URL?: string;
    CIMD_SIDECAR_HMAC_SECRET?: string;
  };
  let originalSecret: string | undefined;
  let originalUrl: string | undefined;

  beforeEach(() => {
    originalSecret = sidecarEnv.CIMD_SIDECAR_HMAC_SECRET;
    originalUrl = sidecarEnv.CIMD_SIDECAR_URL;
    sidecarEnv.CIMD_SIDECAR_HMAC_SECRET = VALID_SECRET;
  });

  afterEach(() => {
    sidecarEnv.CIMD_SIDECAR_HMAC_SECRET = originalSecret as string;
    sidecarEnv.CIMD_SIDECAR_URL = originalUrl as string;
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("returns a 405 without calling fetch when the method is not GET/HEAD", async () => {
    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    const response = await fetchClientMetadataResource("https://example.com/client.json", {
      method: "POST"
    });

    expect(response.status).toBe(405);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it.each([301, 302, 303, 307, 308])("refuses provider redirects with HTTP %i", async (status) => {
    const fetchSpy = vi.fn(async () => new Response(null, {
      status,
      headers: { location: "https://example.com/other.json" }
    }));
    globalThis.fetch = fetchSpy;

    const response = await fetchClientMetadataResource("https://chatgpt.com/oauth/client.json");

    expect(response.status).toBe(502);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy).toHaveBeenCalledWith(expect.any(URL), expect.objectContaining({ redirect: "manual" }));
  });

  it.each([
    "https://claude.ai/oauth/mcp-oauth-client-metadata/confidential_client",
    "https://claude.ai/v1/mcp/jwks"
  ])("fetches the confidential Claude client resource directly: %s", async (url) => {
    const fetchSpy = vi.fn(async () => new Response("{}", {
      headers: { "content-type": "application/json" }
    }));
    globalThis.fetch = fetchSpy;
    sidecarEnv.CIMD_SIDECAR_HMAC_SECRET = undefined;

    const response = await fetchClientMetadataResource(url);

    expect(response.status).toBe(200);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy).toHaveBeenCalledWith(new URL(url), expect.objectContaining({
      method: "GET",
      redirect: "manual"
    }));
  });

  it("revalidates a trusted document directly and preserves a 304", async () => {
    const fetchSpy = vi.fn(async (_target: URL, init: RequestInit) => {
      const headers = new Headers(init.headers);
      expect(headers.get("if-none-match")).toBe('"cached"');
      expect(headers.has("authorization")).toBe(false);
      return new Response(null, { status: 304, headers: { etag: '"cached"' } });
    });
    globalThis.fetch = fetchSpy as typeof fetch;

    const response = await fetchClientMetadataResource("https://claude.ai/oauth/mcp-oauth-client-metadata", {
      headers: { "if-none-match": '"cached"', authorization: "Bearer test-only" }
    });

    expect(response.status).toBe(304);
    expect(response.headers.get("etag")).toBe('"cached"');
  });

  it("returns a 400 without calling fetch when the target URL is not https", async () => {
    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    const response = await fetchClientMetadataResource("http://example.com/client.json");

    expect(response.status).toBe(400);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("fails closed for unsupported CIMD hosts when no remote sidecar is configured", async () => {
    sidecarEnv.CIMD_SIDECAR_URL = undefined as unknown as string;
    sidecarEnv.CIMD_SIDECAR_HMAC_SECRET = undefined;
    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    const response = await fetchClientMetadataResource("https://unlisted-client.example/client.json");

    expect(response.status).toBe(502);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("signs the outgoing request and passes through the sidecar's response unchanged", async () => {
    let capturedInit: RequestInit | undefined;
    let capturedUrl: string | undefined;

    const fetchSpy = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      capturedUrl = String(input);
      capturedInit = init;
      return new Response("metadata-body", { status: 200 });
    });
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    const response = await fetchClientMetadataResource("https://example.com/client.json");

    expect(response.status).toBe(200);
    expect(await response.text()).toBe("metadata-body");
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(capturedUrl).toBe(`${env.CIMD_SIDECAR_URL}/fetch-metadata`);

    const headers = new Headers(capturedInit?.headers);
    expect(headers.get("x-cimd-timestamp")).toBeTruthy();
    expect(headers.get("x-cimd-signature")).toBeTruthy();
    expect(headers.get("x-cimd-signature")).toMatch(/^[0-9a-f]{64}$/);

    const body = JSON.parse(String(capturedInit?.body));
    expect(body.url).toBe("https://example.com/client.json");
    expect(body.method).toBe("GET");
  });

  it("rejects rather than signing when CIMD_SIDECAR_HMAC_SECRET is too short", async () => {
    sidecarEnv.CIMD_SIDECAR_HMAC_SECRET = "too-short";

    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    await expect(
      fetchClientMetadataResource("https://example.com/client.json")
    ).rejects.toThrow(/HMAC_SECRET/);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("also rejects a too-short secret through getSidecarConfig's own validation", () => {
    expect(() =>
      getSidecarConfig(
        overrideSidecarEnv({ CIMD_SIDECAR_URL: "http://localhost:8080", CIMD_SIDECAR_HMAC_SECRET: "too-short" })
      )
    ).toThrow(/HMAC_SECRET/);
  });

  it("accepts a bracketed IPv6 loopback sidecar URL over http://", () => {
    expect(() =>
      getSidecarConfig(
        overrideSidecarEnv({ CIMD_SIDECAR_URL: "http://[::1]:8080", CIMD_SIDECAR_HMAC_SECRET: VALID_SECRET })
      )
    ).not.toThrow();
  });

  it("honors a Request object's own method and headers when passed as input", async () => {
    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    const request = new Request("https://example.com/client.json", { method: "DELETE" });
    const response = await fetchClientMetadataResource(request);

    expect(response.status).toBe(405);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("forwards a Request object's HEAD method and headers through to the sidecar", async () => {
    let capturedBody: string | undefined;

    const fetchSpy = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      capturedBody = String(init?.body);
      return new Response(null, { status: 200 });
    });
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    const request = new Request("https://example.com/client.json", {
      method: "HEAD",
      headers: { "if-none-match": "abc123" }
    });
    const response = await fetchClientMetadataResource(request);

    expect(response.status).toBe(200);
    const body = JSON.parse(String(capturedBody));
    expect(body.method).toBe("HEAD");
    expect(body.headers["if-none-match"]).toBe("abc123");
  });
});

