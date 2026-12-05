
import { env } from "cloudflare:workers";
import type { ClientMetadataResourceFetch } from "@better-auth/oauth-provider";

const PROXY_PATH = "/fetch-metadata";
const DEFAULT_TIMEOUT_MS = 10_000;
const MIN_HMAC_SECRET_LENGTH = 32;
const LOOPBACK_HOSTNAMES = new Set(["localhost", "127.0.0.1", "[::1]"]);

interface SidecarEnv {
  CIMD_SIDECAR_URL: string;
  CIMD_SIDECAR_HMAC_SECRET: string;
  CIMD_SIDECAR_TIMEOUT_MS?: string;
}

export function getSidecarConfig(
  sidecarEnv: typeof env & SidecarEnv = env as typeof env & SidecarEnv
) {
  const rawUrl = sidecarEnv.CIMD_SIDECAR_URL;
  const secret = sidecarEnv.CIMD_SIDECAR_HMAC_SECRET;

  if (!rawUrl) {
    throw new Error("CIMD_SIDECAR_URL is not configured.");
  }

  if (!secret || secret.length < MIN_HMAC_SECRET_LENGTH) {
    throw new Error(
      `CIMD_SIDECAR_HMAC_SECRET must be set and at least ${MIN_HMAC_SECRET_LENGTH} characters long.`
    );
  }

  let sidecarUrl: URL;
  try {
    sidecarUrl = new URL(rawUrl);
  } catch {
    throw new Error(`CIMD_SIDECAR_URL is not a valid URL: ${rawUrl}`);
  }

  const isLoopback = LOOPBACK_HOSTNAMES.has(sidecarUrl.hostname);

  if (sidecarUrl.protocol !== "https:" && !(sidecarUrl.protocol === "http:" && isLoopback)) {
    throw new Error(
      "CIMD_SIDECAR_URL must use https:// outside local development " +
        `(got "${sidecarUrl.protocol}//${sidecarUrl.hostname}").`
    );
  }

  const timeoutMs = Number(sidecarEnv.CIMD_SIDECAR_TIMEOUT_MS ?? DEFAULT_TIMEOUT_MS);

  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new Error("CIMD_SIDECAR_TIMEOUT_MS must be a positive number.");
  }

  return { sidecarUrl, secret, timeoutMs };
}

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function sha256Hex(data: Uint8Array): Promise<string> {
  return toHex(await crypto.subtle.digest("SHA-256", data));
}

async function sign(secret: string, method: string, path: string, timestamp: string, bodyHash: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const message = `${method}\n${path}\n${timestamp}\n${bodyHash}`;
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return toHex(signature);
}

function headersToRecord(headers?: HeadersInit): Record<string, string> {
  return headers ? Object.fromEntries(new Headers(headers)) : {};
}

export const fetchClientMetadataResource: ClientMetadataResourceFetch = async (input, init) => {
  // Normalize input/init exactly like the official `@better-auth/cimd/node`
  // transport does, so a Request passed as `input` has its own method,
  // headers, and signal honored even when `init` omits them.
  const request = input instanceof URL ? new Request(input.href, init) : new Request(input, init);
  const target = new URL(request.url);
  const method = request.method.toUpperCase();

  if (method !== "GET" && method !== "HEAD") {
    return new Response(null, { status: 405 });
  }

  if (target.protocol !== "https:") {
    return new Response(null, { status: 400 });
  }

  const { sidecarUrl, secret, timeoutMs } = getSidecarConfig();

  const body = JSON.stringify({
    url: target.href,
    method,
    headers: headersToRecord(request.headers)
  });

  const bodyHash = await sha256Hex(new TextEncoder().encode(body));
  const timestamp = Date.now().toString();
  const signature = await sign(secret, "POST", PROXY_PATH, timestamp, bodyHash);

  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  const signal = AbortSignal.any([request.signal, timeoutSignal]);

  return fetch(new URL(PROXY_PATH, sidecarUrl), {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-cimd-timestamp": timestamp,
      "x-cimd-signature": signature
    },
    body,
    signal
  });
};
