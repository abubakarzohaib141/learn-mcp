import { DurableObject } from "cloudflare:workers";
import { z } from "zod";
import { createOrderInput } from "./orders";
import { tenantObjectName, type TenantContext } from "./tenant";

const item = z.strictObject({
  product_id: z.number().int().min(1).max(2147483647),
  quantity: z.number().int().min(1).max(10000)
});
export const draftInput = z.strictObject({
  ...item.shape,
  customer_id: z.number().int().min(1).max(2147483647).optional(),
  sold_on: z.iso.date().refine(date => !date.startsWith("0000")).optional()
});
const draft = z.object({
  request_id: z.uuid(), items: z.array(item).max(25),
  customer_id: draftInput.shape.customer_id, sold_on: draftInput.shape.sold_on,
  submitting: z.boolean(), expires_at: z.number()
});
export const draftResponse = z.object({ draft: draft.omit({ request_id: true }).nullable() });
type Draft = z.infer<typeof draft>;
const draftLifetime = 24 * 60 * 60 * 1000;
const rateWindow = 60_000;

export function stateOf(ctx: TenantContext, bindings: Env) {
  return bindings.USER_STATE.getByName(tenantObjectName(ctx));
}

export class UserState extends DurableObject {
  async consumeConfirmation(nonce: string) {
    return this.ctx.storage.transaction(async tx => {
      const now = Date.now();
      const entries = (await tx.get<[string, number][]>("confirmations") ?? [])
        .filter(([, expiry]) => expiry > now);
      if (entries.some(([id]) => id === nonce) || entries.length >= 100) return false;
      await tx.put("confirmations", [...entries, [nonce, now + 181_000]]);
      return true;
    });
  }

  async admitWrite() {
    return this.ctx.storage.transaction(async tx => {
      const now = Date.now();
      const recent = (await tx.get<number[]>("writes") ?? []).filter(time => now - time < rateWindow);
      if (recent.length >= 20) return Math.max(1, Math.ceil((recent[0] + rateWindow - now) / 1000));
      await tx.put("writes", [...recent, now]);
      return 0;
    });
  }

  async view() {
    const value = await this.ctx.storage.get<Draft>("draft");
    return draftResponse.parse({ draft: value && value.expires_at > Date.now() ? value : null });
  }

  async add(input: z.infer<typeof draftInput>) {
    return this.ctx.storage.transaction(async tx => {
      const past = await tx.get<Draft>("draft");
      const expires_at = Date.now() + draftLifetime;
      const existing = past && past.expires_at > Date.now() ? past : undefined;
      if (existing?.submitting) return { error: "Retry submitting the existing draft before editing it." } as const;
      const items = existing?.items ?? [];
      const previous = items.find(row => row.product_id === input.product_id);
      const quantity = (previous?.quantity ?? 0) + input.quantity;
      if (quantity > 10000 || (!previous && items.length >= 25)) return { error: "The draft exceeds the item or quantity limit." } as const;
      const next: Draft = {
        request_id: existing?.request_id ?? crypto.randomUUID(),
        items: [...items.filter(row => row.product_id !== input.product_id), { product_id: input.product_id, quantity }],
        customer_id: input.customer_id ?? existing?.customer_id,
        sold_on: input.sold_on ?? existing?.sold_on,
        submitting: false, expires_at
      };
      await tx.put("draft", next);
      await tx.setAlarm(expires_at);
      return { data: draftResponse.parse({ draft: next }) } as const;
    });
  }

  async clear(expected?: string) {
    return this.ctx.storage.transaction(async tx => {
      const existing = await tx.get<Draft>("draft");
      const current = draftResponse.parse({ draft: existing && existing.expires_at > Date.now() ? existing : null }).draft;
      if (expected !== undefined && JSON.stringify(current) !== expected) return false;
      if (existing?.submitting && existing.expires_at > Date.now()) return false;
      await tx.delete("draft");
      await tx.deleteAlarm();
      return true;
    });
  }

  async beginSubmission() {
    return this.ctx.storage.transaction(async tx => {
      const current = await tx.get<Draft>("draft");
      if (!current || current.expires_at <= Date.now()) return { error: "There is no active draft." } as const;
      const order = createOrderInput.safeParse({
        customer_id: current.customer_id, sold_on: current.sold_on, items: current.items, request_id: current.request_id
      });
      if (!order.success) return { error: "Add a customer ID, sale date, and at least one product before submitting." } as const;
      await tx.put("draft", { ...current, submitting: true });
      return { order: order.data } as const;
    });
  }

  async finishSubmission(requestId: string, saved: boolean) {
    await this.ctx.storage.transaction(async tx => {
      const current = await tx.get<Draft>("draft");
      if (!current || current.request_id !== requestId) return;
      if (saved) {
        await tx.delete("draft");
        await tx.deleteAlarm();
      } else {
        await tx.put("draft", { ...current, request_id: crypto.randomUUID(), submitting: false });
      }
    });
  }

  async alarm() {
    await this.ctx.storage.transaction(async tx => {
      const current = await tx.get<Draft>("draft");
      if (current && current.expires_at > Date.now()) await tx.setAlarm(current.expires_at);
      else await tx.delete("draft");
    });
  }
}

