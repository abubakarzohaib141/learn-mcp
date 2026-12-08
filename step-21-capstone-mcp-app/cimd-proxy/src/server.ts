
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { pathToFileURL } from "node:url";
import { fetchClientMetadataResource as defaultTransport } from "@better-auth/cimd/node";
import type { ClientMetadataResourceFetch } from "@better-auth/oauth-provider";

const PROXY_PATH = "/fetch-metadata";
const ALLOWED_METHODS = new Set(["GET", "HEAD"]);
const MAX_REQUEST_BODY_BYTES = 8 * 1024;
const MIN_HMAC_SECRET_LENGTH = 32;
const ABSOLUTE_MAX_RESPONSE_BYTES = 1024 * 1024;

export interface ProxyConfig {
  hmacSecret: string;
  maxClockSkewMs: number;
  maxResponseBytes: number;
  upstreamTimeoutMs: number;
  transport: ClientMetadataResourceFetch;
}

export interface RawProxyConfig {
  hmacSecret: string | undefined;
  maxClockSkewMs: string | undefined;
  maxResponseBytes: string | undefined;
  upstreamTimeoutMs: string | undefined;
  transport?: ClientMetadataResourceFetch;
}

export function resolveConfig(raw: RawProxyConfig): ProxyConfig {
  const hmacSecret = raw.hmacSecret;

  if (!hmacSecret || hmacSecret.length < MIN_HMAC_SECRET_LENGTH) {
    throw new Error(
      `CIMD_PROXY_HMAC_SECRET must be set and at least ${MIN_HMAC_SECRET_LENGTH} characters long.`
    );
  }

  const maxClockSkewMs = Number(raw.maxClockSkewMs ?? 60_000);

  if (!Number.isFinite(maxClockSkewMs) || maxClockSkewMs <= 0) {
    throw new Error("CIMD_PROXY_MAX_CLOCK_SKEW_MS must be a positive number.");
  }

  const maxResponseBytes = Number(raw.maxResponseBytes ?? 5120);

  if (
    !Number.isFinite(maxResponseBytes) ||
    maxResponseBytes <= 0 ||
    maxResponseBytes > ABSOLUTE_MAX_RESPONSE_BYTES
  ) {
    throw new Error(
      `CIMD_PROXY_MAX_RESPONSE_BYTES must be a positive number no greater than ${ABSOLUTE_MAX_RESPONSE_BYTES}.`
    );
  }

  const upstreamTimeoutMs = Number(raw.upstreamTimeoutMs ?? 10_000);

  if (!Number.isFinite(upstreamTimeoutMs) || upstreamTimeoutMs <= 0) {
    throw new Error("CIMD_PROXY_UPSTREAM_TIMEOUT_MS must be a positive number.");
  }

  return {
    hmacSecret,
    maxClockSkewMs,
    maxResponseBytes,
    upstreamTimeoutMs,
    transport: raw.transport ?? defaultTransport
  };
}

function sign(
  secret: string,
  method: string,
  path: string,
  timestamp: string,
  bodyHash: string
): string {
  const message = `${method}\n${path}\n${timestamp}\n${bodyHash}`;

  return createHmac("sha256", secret)
    .update(message)
    .digest("hex");
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);

  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

async function readBody(
  req: IncomingMessage,
  limit: number
): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let total = 0;

  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk)
      ? chunk
      : Buffer.from(chunk);

    total += buffer.length;

    if (total > limit) {
      throw new Error("Request body too large.");
    }

    chunks.push(buffer);
  }

  return Buffer.concat(chunks);
}

function flattenHeaders(headers: Headers): Record<string, string> {
  const HOP_BY_HOP = new Set([
    "connection",
    "transfer-encoding",
    "keep-alive"
  ]);

  const out: Record<string, string> = {};

  for (const [key, value] of headers) {
    if (!HOP_BY_HOP.has(key.toLowerCase())) {
      out[key] = value;
    }
  }

  return out;
}

function sendBadGateway(res: ServerResponse): void {
  if (res.destroyed || res.headersSent) {
    return;
  }

  res.writeHead(502).end();
}

export function createProxyServer(config: ProxyConfig) {
  // Prevent exact replay of a previously accepted signed request.
  // Entries expire after twice the allowed clock-skew window.
  const seenSignatures = new Map<string, number>();

  return createServer(async (req: IncomingMessage, res: ServerResponse) => {
    req.on("error", () => {
      // The client disconnected or reset the request.
    });

    res.on("error", () => {
      // The client disconnected before the response completed.
    });

    if (req.method !== "POST" || req.url !== PROXY_PATH) {
      res.writeHead(404).end();
      return;
    }

    let rawBody: Buffer;

    try {
      rawBody = await readBody(req, MAX_REQUEST_BODY_BYTES);
    } catch {
      if (!res.destroyed) {
        res.writeHead(413).end();
      }
      return;
    }

    const timestamp = req.headers["x-cimd-timestamp"];
    const signature = req.headers["x-cimd-signature"];

    if (typeof timestamp !== "string" || typeof signature !== "string") {
      res.writeHead(401).end();
      return;
    }

    const skew = Math.abs(Date.now() - Number(timestamp));

    if (!Number.isFinite(skew) || skew > config.maxClockSkewMs) {
      res.writeHead(401).end();
      return;
    }

    const bodyHash = createHash("sha256")
      .update(rawBody)
      .digest("hex");

    const expected = sign(
      config.hmacSecret,
      "POST",
      PROXY_PATH,
      timestamp,
      bodyHash
    );

    if (!safeEqual(expected, signature)) {
      res.writeHead(401).end();
      return;
    }

    const now = Date.now();

    for (const [sig, expiry] of seenSignatures) {
      if (expiry <= now) {
        seenSignatures.delete(sig);
      }
    }

    if (seenSignatures.has(signature)) {
      res.writeHead(401).end();
      return;
    }

    seenSignatures.set(
      signature,
      now + config.maxClockSkewMs * 2
    );

    let payload: {
      url?: string;
      method?: string;
      headers?: Record<string, string>;
    };

    try {
      payload = JSON.parse(rawBody.toString("utf8"));
    } catch {
      res.writeHead(400).end();
      return;
    }

    const {
      url,
      method = "GET",
      headers = {}
    } = payload;

    if (
      typeof url !== "string" ||
      !ALLOWED_METHODS.has(method)
    ) {
      res.writeHead(400).end();
      return;
    }

    let target: URL;

    try {
      target = new URL(url);
    } catch {
      res.writeHead(400).end();
      return;
    }

    if (target.protocol !== "https:") {
      res.writeHead(400).end();
      return;
    }

    const controller = new AbortController();

    const timeoutId = setTimeout(() => {
      controller.abort(new Error("Upstream request timed out"));
    }, config.upstreamTimeoutMs);

    // A response close before writableEnded means the client
    // disconnected before receiving the complete response.
    const onResponseClose = () => {
      if (!res.writableEnded && !controller.signal.aborted) {
        controller.abort(new Error("Client disconnected"));
      }
    };

    res.once("close", onResponseClose);

    let upstream: Response;
    const collected: Uint8Array[] = [];
    let total = 0;
    let oversized = false;

    try {
      upstream = await config.transport(target, {
        method,
        headers,
        signal: controller.signal
      });

      if (controller.signal.aborted) {
        throw controller.signal.reason ??
          new Error("Upstream request aborted");
      }

      if (upstream.body && method !== "HEAD") {
        const reader = upstream.body.getReader();

        // Also cancel custom or non-standard transport streams
        // when our timeout or client-disconnect signal fires.
        const cancelReader = () => {
          void reader.cancel(controller.signal.reason).catch(() => {
            // The stream may already be closed or cancelled.
          });
        };

        controller.signal.addEventListener(
          "abort",
          cancelReader,
          { once: true }
        );

        try {
          if (controller.signal.aborted) {
            cancelReader();
          }

          while (true) {
            const { done, value } = await reader.read();

            if (done) {
              break;
            }

            total += value.byteLength;

            if (total > config.maxResponseBytes) {
              oversized = true;

              await reader.cancel().catch(() => {
                // Ignore cancellation errors.
              });

              break;
            }

            collected.push(value);
          }

          if (controller.signal.aborted) {
            throw controller.signal.reason ??
              new Error("Upstream request aborted");
          }
        } finally {
          controller.signal.removeEventListener(
            "abort",
            cancelReader
          );
        }
      }

      if (controller.signal.aborted) {
        throw controller.signal.reason ??
          new Error("Upstream request aborted");
      }
    } catch (error) {
      console.error(
        "CIMD proxy: upstream fetch failed:",
        error
      );

      sendBadGateway(res);
      return;
    } finally {
      // The timeout stays active through the complete body read.
      clearTimeout(timeoutId);
      res.removeListener("close", onResponseClose);
    }

    if (res.destroyed) {
      return;
    }

    if (oversized) {
      sendBadGateway(res);
      return;
    }

    res.writeHead(
      upstream.status,
      flattenHeaders(upstream.headers)
    );

    for (const chunk of collected) {
      if (res.destroyed) {
        return;
      }

      res.write(Buffer.from(chunk));
    }

    res.end();
  });
}

const isMainModule =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMainModule) {
  let config: ProxyConfig;

  try {
    config = resolveConfig({
      hmacSecret: process.env.CIMD_PROXY_HMAC_SECRET,
      maxClockSkewMs: process.env.CIMD_PROXY_MAX_CLOCK_SKEW_MS,
      maxResponseBytes: process.env.CIMD_PROXY_MAX_RESPONSE_BYTES,
      upstreamTimeoutMs: process.env.CIMD_PROXY_UPSTREAM_TIMEOUT_MS
    });
  } catch (error) {
    console.error(
      "CIMD proxy: invalid configuration:",
      (error as Error).message
    );

    process.exit(1);
  }

  const server = createProxyServer(config);
  const port = Number(process.env.PORT ?? 8080);

  server.listen(port, () => {
    console.log(`CIMD proxy listening on :${port}`);
  });
}

