import { createRequestStateCodec, inputRequired, type ClientCapabilities, type ServerContext } from "@modelcontextprotocol/server";
import { createHash } from "node:crypto";
import { z } from "zod";
import type { TenantContext } from "./tenant";

export const confirmationFields = {
  confirmation: z.strictObject({ state: z.string().min(1).max(2048), word: z.literal("CONFIRM") }).optional()
};

export function confirmationCodec(key: string, ttlSeconds = 180) {
  return createRequestStateCodec<{ tool: string; digest: string; nonce: string }>({
    key, ttlSeconds,
    bind: ctx => {
      const identity = ctx.http?.authInfo?.extra?.tenant as TenantContext | undefined;
      if (!identity) throw new Error("Missing confirmation principal.");
      return JSON.stringify([identity.orgId, identity.userId]);
    }
  });
}

export function confirmationDigest(args: object) {
  return createHash("sha256").update(JSON.stringify(args)).digest("hex");
}

export async function confirmAction(
  rpc: ServerContext, secret: string, tool: string, args: object, explanation: string,
  fallback: { state: string; word: "CONFIRM" } | undefined,
  consume: (nonce: string) => Promise<boolean>
) {
  const codec = confirmationCodec(secret);
  const digest = confirmationDigest(args);
  const native = rpc.mcpReq.inputResponses?.confirmation;
  if (native || fallback) {
    try {
      if (native && !z.object({ action: z.literal("accept"), content: z.object({ word: z.literal("CONFIRM") }) }).safeParse(native).success) {
        throw new Error("declined");
      }
      const payload = fallback ? await codec.verify(fallback.state, rpc) : rpc.mcpReq.requestState<{ tool: string; digest: string; nonce: string }>();
      if (payload?.tool !== tool || payload.digest !== digest || !await consume(payload.nonce)) throw new Error("mismatch");
      return;
    } catch {
      return { isError: true, content: [{ type: "text" as const, text: "Confirmation was declined or is invalid. Start a new confirmation." }] };
    }
  }
  const state = await codec.mint({ tool, digest, nonce: crypto.randomUUID() }, rpc);
  const capabilities = rpc.mcpReq.envelope as Record<string, ClientCapabilities> | undefined;
  if (capabilities?.["io.modelcontextprotocol/clientCapabilities"]?.elicitation?.form) {
    return inputRequired({
      requestState: state,
      inputRequests: { confirmation: { method: "elicitation/create", params: {
        mode: "form", message: `${explanation} Type CONFIRM to continue.`,
        requestedSchema: { type: "object", properties: { word: { type: "string" } }, required: ["word"] }
      } } }
    });
  }
  return { isError: true, content: [{ type: "text" as const, text:
    `${explanation} Ask the user to type CONFIRM. Then call this tool with the same arguments and confirmation.state=${state}, confirmation.word=CONFIRM.` }] };
}

