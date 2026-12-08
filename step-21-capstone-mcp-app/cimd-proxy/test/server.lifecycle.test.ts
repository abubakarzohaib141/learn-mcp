
import { afterEach, describe, expect, it } from "vitest";
import { createHash, createHmac } from "node:crypto";
import type { AddressInfo } from "node:net";
import { createProxyServer, resolveConfig } from "../src/server";

const SECRET = "test-secret-at-least-32-characters-long";

function signedHeaders(body: string) {
  const timestamp = Date.now().toString();
  const bodyHash = createHash("sha256").update(body).digest("hex");

  const signature = createHmac("sha256", SECRET)
    .update(`POST\n/fetch-metadata\n${timestamp}\n${bodyHash}`)
    .digest("hex");

  return {
    "x-cimd-timestamp": timestamp,
    "x-cimd-signature": signature
  };
}

async function startServer(
  upstreamTimeoutMs: string,
  transport: NonNullable<
    Parameters<typeof resolveConfig>[0]["transport"]
  >
) {
  const config = resolveConfig({
    hmacSecret: SECRET,
    maxClockSkewMs: undefined,
    maxResponseBytes: undefined,
    upstreamTimeoutMs,
    transport
  });

  const server = createProxyServer(config);

  await new Promise<void>((resolve) => {
    server.listen(0, resolve);
  });

  const address = server.address() as AddressInfo;

  return {
    server,
    url: `http://127.0.0.1:${address.port}/fetch-metadata`
  };
}

describe("CIMD proxy lifecycle", () => {
  let server: ReturnType<typeof createProxyServer> | undefined;

  afterEach(async () => {
    if (!server) return;

    await new Promise<void>((resolve, reject) => {
      server!.close((error) => {
        if (error) reject(error);
        else resolve();
      });
    });

    server = undefined;
  });

  it("keeps the timeout active while reading the upstream response body", async () => {
    const { server: runningServer, url } = await startServer(
      "100",
      async () => {
        return new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              controller.enqueue(
                new TextEncoder().encode("partial response")
              );

              // Intentionally never close the stream.
            }
          })
        );
      }
    );

    server = runningServer;

    const body = JSON.stringify({
      url: "https://example.com/client.json"
    });

    const response = await fetch(url, {
      method: "POST",
      headers: signedHeaders(body),
      body
    });

    expect(response.status).toBe(502);
    expect(await response.text()).toBe("");
  });

  it("aborts the upstream request when the client disconnects", async () => {
    let capturedSignal: AbortSignal | undefined;
    let markTransportStarted!: () => void;

    const transportStarted = new Promise<void>((resolve) => {
      markTransportStarted = resolve;
    });

    const { server: runningServer, url } = await startServer(
      "5000",
      async (_input, init) => {
        capturedSignal = init?.signal;
        markTransportStarted();

        return new Response(
          new ReadableStream<Uint8Array>({
            start() {
              // Intentionally keep the upstream response open.
            }
          })
        );
      }
    );

    server = runningServer;

    const body = JSON.stringify({
      url: "https://example.com/client.json"
    });

    const clientController = new AbortController();

    const request = fetch(url, {
      method: "POST",
      headers: signedHeaders(body),
      body,
      signal: clientController.signal
    });

    await transportStarted;

    clientController.abort();

    await expect(request).rejects.toThrow();

    expect(capturedSignal).toBeDefined();

    const upstreamSignal = capturedSignal!;

    if (!upstreamSignal.aborted) {
      await new Promise<void>((resolve) => {
        upstreamSignal.addEventListener("abort", () => resolve(), {
          once: true
        });
      });
    }

    expect(upstreamSignal.aborted).toBe(true);
  });
});

