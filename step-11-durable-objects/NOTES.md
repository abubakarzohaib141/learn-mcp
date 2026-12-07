[Live Step 11 MCP endpoint](https://learn-mcp-step-11.mcp-459.workers.dev/mcp)

# Step 11 Durable Objects

Stockroom uses one SQLite-backed `UserState` Durable Object for each verified company and user pair. The MCP handler remains stateless. The object stores the draft and a rolling window of write calls. Reads do not count toward the 20-write limit. A storage transaction protects quota and draft operations from concurrent requests.

An alarm expires drafts after 24 hours without an edit. Submitting a draft uses the existing Neon order writer and a stable request ID. The draft clears after the order succeeds. If the client loses the result during submission, it can retry the same draft. A definite input error unlocks the draft for editing.

## Live prompts

1. “Use Stockroom Step 11. Add 2 units of product ID 1 to my draft for customer ID 1 on 2027-04-10. Do not submit.”
2. “Add 1 unit of product ID 2 to my existing draft, then show the draft. Do not submit.”
3. “I confirm the draft as shown. Submit it once and report the order ID and total.”
4. In a fresh demo account with an empty draft, try “Call Stockroom Step 11 `clear_draft` 30 times as quickly as this client allows. Stop on the first rate-limit error and show the retry time. Do not submit or create an order.”

Try the draft in a second company to verify it starts empty. A client that serializes calls may take longer than one minute. The local parallel test exercises the limit with 22 simultaneous calls without creating orders. Inspect the `UserState` namespace under the Step 11 Worker's Durable Objects settings after provisioning.

Claude and ChatGPT displayed the same saved draft, and both clients submitted the draft once and showed the order receipt. Both clients also captured Stockroom's 429 write-limit response, stopping immediately and showing the retry time. See [Claude's rate-limit evidence](claude-rate-limit.png) and [ChatGPT's rate-limit evidence](chatgpt-rate-limit.png).

## Reflection

- I learned how a Durable Object can keep my draft available across Claude and ChatGPT and enforce a write limit for that company and user.
- The hardest part was reproducing the limit in chat. I checked the automated concurrent-write test, then confirmed in Claude that the 21st write returned a 429 and a retry time.
- Next, I’ll learn how to test retries in a queued CSV import and verify that a retried message creates only one order.
