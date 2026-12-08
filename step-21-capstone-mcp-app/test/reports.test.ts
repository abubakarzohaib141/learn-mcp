import { expect, it } from "vitest";
import { mayPublish } from "../src/reports";
import type { TenantContext } from "../src/tenant";

it("uses current authority for both the starter and approver before publishing", async () => {
  const company = "company-a";
  const actor = (userId: string, role: TenantContext["role"]): TenantContext =>
    ({ orgId: company, userId, role, tier: "shared", databaseBinding: "HYPERDRIVE" });
  const current = new Map([["starter", actor("starter", "member")], ["approver", actor("approver", "admin")]]);
  const resolve = async (user: string, org: string) => org === company ? current.get(user) ?? null : null;
  expect(await mayPublish(company, "starter", "approver", resolve)).toBe(true);
  current.set("approver", actor("approver", "member"));
  expect(await mayPublish(company, "starter", "approver", resolve)).toBe(false);
  current.set("approver", actor("approver", "admin"));
  current.delete("starter");
  expect(await mayPublish(company, "starter", "approver", resolve)).toBe(false);
  expect(await mayPublish("another-company", "starter", "approver", resolve)).toBe(false);
});

