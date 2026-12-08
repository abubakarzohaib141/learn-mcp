# Step 21 distribution checklist

- Stripe is configured in test mode only; live keys are never committed.
- Checkout is created server-side and returned as a URL for clients that support URL elicitation.
- Webhook handling must verify Stripe signatures before changing a company plan.
- Plan and usage rows are tenant-scoped with Neon RLS.
- Usage limits are enforced atomically per company and month.
- Stripe event IDs are stored for idempotent, out-of-order-safe webhook processing.
- ChatGPT and Claude smoke tests cover `get_my_plan`, checkout, and the limit response.
- The final production URL and evidence belong in `NOTES.md` before tagging `step-21-done`.

