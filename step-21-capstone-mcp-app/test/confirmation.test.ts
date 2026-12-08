import { expect, it, vi } from "vitest";
import type { ServerContext } from "@modelcontextprotocol/server";
import { confirmationCodec, confirmationDigest } from "../src/confirmation";

const key = "a-local-test-key-that-is-at-least-32-bytes";
const rpc = (orgId: string, userId: string) =>
  // The codec only reads the authenticated principal from the request context.
  ({ http: { authInfo: { extra: { tenant: { orgId, userId } } } } }) as unknown as ServerContext;

it("refuses a changed token, a different principal, and an expired confirmation", async () => {
  const codec = confirmationCodec(key, 3);
  const owner = rpc("company-a", "owner");
  const body = { tool: "remove_member", digest: confirmationDigest({ email: "member@example.com" }), nonce: "nonce" };
  const state = await codec.mint(body, owner);
  expect(await codec.verify(state, owner)).toEqual(body);
  await expect(codec.verify(state, rpc("company-b", "owner"))).rejects.toThrow("bind");
  await expect(codec.verify(state, rpc("company-a", "other"))).rejects.toThrow("bind");
  const [version, encoded, mac] = state.split(".");
  await expect(codec.verify(`${version}.${encoded}.${mac[0] === "a" ? "b" : "a"}${mac.slice(1)}`, owner)).rejects.toThrow();
  const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 4000);
  try {
    await expect(codec.verify(state, owner)).rejects.toThrow("expired");
  } finally {
    clock.mockRestore();
  }
});

