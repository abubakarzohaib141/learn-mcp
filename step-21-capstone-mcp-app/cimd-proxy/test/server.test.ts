
import { describe, expect, it, afterEach } from "vitest";
import { createHash, createHmac } from "node:crypto";
import type { AddressInfo } from "node:net";
import { createProxyServer, resolveConfig, type ProxyConfig } from "../src/server";

const SECRET = "test-secret-at-least-32-characters-long";

function sign(secret: string, body: string, timestamp: string): string {
  const bodyHash = createHash("sha256").update(body).digest("hex");
  return createHmac("sha256", secret)
    .update(`POST\n/fetch-metadata\n${timestamp}\n${bodyHash}`)
    .digest("hex");
}

async function startServer(config: ProxyConfig) {
  const server = createProxyServer(config);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const { port } = server.address() as AddressInfo;
  return { server, baseUrl: `http://127.0.0.1:${port}` };
}

describe("resolveConfig", () => {
  it("rejects a missing HMAC secret", () => {
    expect(() =>
      resolveConfig({ hmacSecret: undefined, maxClockSkewMs: undefined, maxResponseBytes: undefined, upstreamTimeoutMs: undefined })
    ).toThrow(/HMAC_SECRET/);
  });

  it("rejects an HMAC secret shorter than 32 characters", () => {
    expect(() =>
      resolveConfig({ hmacSecret: "too-short", maxClockSkewMs: undefined, maxResponseBytes: undefined, upstreamTimeoutMs: undefined })
    ).toThrow(/HMAC_SECRET/);
  });

  it("rejects a non-positive response byte limit", () => {
    expect(() =>
      resolveConfig({ hmacSecret: SECRET, maxClockSkewMs: undefined, maxResponseBytes: "0", upstreamTimeoutMs: undefined })
    ).toThrow(/MAX_RESPONSE_BYTES/);
  });

  it("rejects a response byte limit above the absolute ceiling", () => {
    expect(() =>
      resolveConfig({ hmacSecret: SECRET, maxClockSkewMs: undefined, maxResponseBytes: String(10 * 1024 * 1024), upstreamTimeoutMs: undefined })
    ).toThrow(/MAX_RESPONSE_BYTES/);
  });

  it("accepts valid configuration and applies defaults", () => {
    const config = resolveConfig({ hmacSecret: SECRET, maxClockSkewMs: undefined, maxResponseBytes: undefined, upstreamTimeoutMs: undefined });
    expect(config.maxClockSkewMs).toBe(60_000);
    expect(config.maxResponseBytes).toBe(5120);
    expect(config.upstreamTimeoutMs).toBe(10_000);
  });
});

describe("CIMD proxy server", () => {
  let server: ReturnType<typeof createProxyServer>;
  let baseUrl: string;

  afterEach(() => {
    server?.close();
  });

  it("rejects a request with no signature headers", async () => {
    ({ server, baseUrl } = await startServer(
      resolveConfig({ hmacSecret: SECRET, maxClockSkewMs: undefined, maxResponseBytes: undefined, upstreamTimeoutMs: undefined, transport: async () => new Response("ok") })
    ));
    const res = await fetch(`${baseUrl}/fetch-metadata`, { method: "POST", body: JSON.stringify({ url: "https://example.com/client.json" }) });
    expect(res.status).toBe(401);
  });

  it("rejects a tampered body (signature mismatch)", async () => {
    ({ server, baseUrl } = await startServer(
      resolveConfig({ hmacSecret: SECRET, maxClockSkewMs: undefined, maxResponseBytes: undefined, upstreamTimeoutMs: undefined, transport: async () => new Response("ok") })
    ));
    const signedBody = JSON.stringify({ url: "https://example.com/client.json" });
    const timestamp = Date.now().toString();
    const signature = sign(SECRET, signedBody, timestamp);
    const res = await fetch(`${baseUrl}/fetch-metadata`, {
      method: "POST",
      headers: { "x-cimd-timestamp": timestamp, "x-cimd-signature": signature },
      body: JSON.stringify({ url: "https://attacker.example/evil.json" })
    });
    expect(res.status).toBe(401);
  });

  it("rejects a stale timestamp", async () => {
    ({ server, baseUrl } = await startServer(
      resolveConfig({ hmacSecret: SECRET, maxClockSkewMs: undefined, maxResponseBytes: undefined, upstreamTimeoutMs: undefined, transport: async () => new Response("ok") })
    ));
    const body = JSON.stringify({ url: "https://example.com/client.json" });
    const staleTimestamp = (Date.now() - 10 * 60_000).toString();
    const signature = sign(SECRET, body, staleTimestamp);
    const res = await fetch(`${baseUrl}/fetch-metadata`, { method: "POST", headers: { "x-cimd-timestamp": staleTimestamp, "x-cimd-signature": signature }, body });
    expect(res.status).toBe(401);
  });

  it("rejects a non-https target URL", async () => {
    ({ server, baseUrl } = await startServer(
      resolveConfig({ hmacSecret: SECRET, maxClockSkewMs: undefined, maxResponseBytes: undefined, upstreamTimeoutMs: undefined, transport: async () => new Response("ok") })
    ));
    const body = JSON.stringify({ url: "http://example.com/client.json" });
    const timestamp = Date.now().toString();
    const signature = sign(SECRET, body, timestamp);
    const res = await fetch(`${baseUrl}/fetch-metadata`, { method: "POST", headers: { "x-cimd-timestamp": timestamp, "x-cimd-signature": signature }, body });
    expect(res.status).toBe(400);
  });

  it("rejects a disallowed method for the target", async () => {
    ({ server, baseUrl } = await startServer(
      resolveConfig({ hmacSecret: SECRET, maxClockSkewMs: undefined, maxResponseBytes: undefined, upstreamTimeoutMs: undefined, transport: async () => new Response("ok") })
    ));
    const body = JSON.stringify({ url: "https://example.com/client.json", method: "POST" });
    const timestamp = Date.now().toString();
    const signature = sign(SECRET, body, timestamp);
    const res = await fetch(`${baseUrl}/fetch-metadata`, { method: "POST", headers: { "x-cimd-timestamp": timestamp, "x-cimd-signature": signature }, body });
    expect(res.status).toBe(400);
  });

  it("proxies a valid signed request and relays the transport's response", async () => {
    let seenUrl: string | undefined;
    ({ server, baseUrl } = await startServer(
      resolveConfig({ hmacSecret: SECRET, maxClockSkewMs: undefined, maxResponseBytes: undefined, upstreamTimeoutMs: undefined, transport: async (input) => { seenUrl = String(input); return new Response("metadata-body", { status: 200 }); } })
    ));
    const body = JSON.stringify({ url: "https://example.com/client.json" });
    const timestamp = Date.now().toString();
    const signature = sign(SECRET, body, timestamp);
    const res = await fetch(`${baseUrl}/fetch-metadata`, { method: "POST", headers: { "x-cimd-timestamp": timestamp, "x-cimd-signature": signature }, body });
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("metadata-body");
    expect(seenUrl).toBe("https://example.com/client.json");
  });

  it("rejects an exact replay of a previously accepted request", async () => {
    let callCount = 0;
    ({ server, baseUrl } = await startServer(
      resolveConfig({ hmacSecret: SECRET, maxClockSkewMs: undefined, maxResponseBytes: undefined, upstreamTimeoutMs: undefined, transport: async () => { callCount += 1; return new Response("metadata-body", { status: 200 }); } })
    ));
    const body = JSON.stringify({ url: "https://example.com/client.json" });
    const timestamp = Date.now().toString();
    const signature = sign(SECRET, body, timestamp);
    const headers = { "x-cimd-timestamp": timestamp, "x-cimd-signature": signature };

    const first = await fetch(`${baseUrl}/fetch-metadata`, { method: "POST", headers, body });
    expect(first.status).toBe(200);

    const replay = await fetch(`${baseUrl}/fetch-metadata`, { method: "POST", headers, body });
    expect(replay.status).toBe(401);
    expect(callCount).toBe(1);
  });

  it("relays a 304 Not Modified with no body", async () => {
    ({ server, baseUrl } = await startServer(
      resolveConfig({ hmacSecret: SECRET, maxClockSkewMs: undefined, maxResponseBytes: undefined, upstreamTimeoutMs: undefined, transport: async () => new Response(null, { status: 304 }) })
    ));
    const body = JSON.stringify({ url: "https://example.com/client.json" });
    const timestamp = Date.now().toString();
    const signature = sign(SECRET, body, timestamp);
    const res = await fetch(`${baseUrl}/fetch-metadata`, { method: "POST", headers: { "x-cimd-timestamp": timestamp, "x-cimd-signature": signature }, body });
    expect(res.status).toBe(304);
  });

  it.each([301, 302, 303, 307, 308])(
    "relays a %i redirect response as-is instead of following it",
    async (status) => {
      ({ server, baseUrl } = await startServer(
        resolveConfig({ hmacSecret: SECRET, maxClockSkewMs: undefined, maxResponseBytes: undefined, upstreamTimeoutMs: undefined, transport: async () => new Response(null, { status, headers: { location: "https://attacker.example/" } }) })
      ));
      const body = JSON.stringify({ url: "https://example.com/client.json" });
      const timestamp = Date.now().toString();
      const signature = sign(SECRET, body, timestamp);
      const res = await fetch(`${baseUrl}/fetch-metadata`, { method: "POST", headers: { "x-cimd-timestamp": timestamp, "x-cimd-signature": signature }, body, redirect: "manual" });
      expect(res.status).toBe(status);
    }
  );

  it("fails closed when the transport's response exceeds the size cap", async () => {
    ({ server, baseUrl } = await startServer(
      resolveConfig({ hmacSecret: SECRET, maxClockSkewMs: undefined, maxResponseBytes: "4", upstreamTimeoutMs: undefined, transport: async () => new Response("way more than four bytes", { status: 200 }) })
    ));
    const body = JSON.stringify({ url: "https://example.com/client.json" });
    const timestamp = Date.now().toString();
    const signature = sign(SECRET, body, timestamp);
    const res = await fetch(`${baseUrl}/fetch-metadata`, { method: "POST", headers: { "x-cimd-timestamp": timestamp, "x-cimd-signature": signature }, body });
    expect(res.status).toBe(502);
    expect(await res.text()).toBe("");
  });

  it("does not leak the upstream error message when the transport throws", async () => {
    ({ server, baseUrl } = await startServer(
      resolveConfig({ hmacSecret: SECRET, maxClockSkewMs: undefined, maxResponseBytes: undefined, upstreamTimeoutMs: undefined, transport: async () => { throw new Error("super secret internal detail"); } })
    ));
    const body = JSON.stringify({ url: "https://example.com/client.json" });
    const timestamp = Date.now().toString();
    const signature = sign(SECRET, body, timestamp);
    const res = await fetch(`${baseUrl}/fetch-metadata`, { method: "POST", headers: { "x-cimd-timestamp": timestamp, "x-cimd-signature": signature }, body });
    expect(res.status).toBe(502);
    const text = await res.text();
    expect(text).not.toContain("super secret internal detail");
  });

  it("aborts the upstream fetch when it exceeds the timeout", async () => {
    let wasAborted = false;
    ({ server, baseUrl } = await startServer(
      resolveConfig({
        hmacSecret: SECRET, maxClockSkewMs: undefined, maxResponseBytes: undefined, upstreamTimeoutMs: "50",
        transport: (_input, init) => new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => { wasAborted = true; reject(new Error("aborted")); });
        })
      })
    ));
    const body = JSON.stringify({ url: "https://example.com/client.json" });
    const timestamp = Date.now().toString();
    const signature = sign(SECRET, body, timestamp);
    const res = await fetch(`${baseUrl}/fetch-metadata`, { method: "POST", headers: { "x-cimd-timestamp": timestamp, "x-cimd-signature": signature }, body });
    expect(res.status).toBe(502);
    expect(wasAborted).toBe(true);
  });
});

