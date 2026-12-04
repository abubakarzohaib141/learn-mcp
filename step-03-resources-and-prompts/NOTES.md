# Step 03 Notes

## Tools vs Resources vs Prompts

### Tools
**Who controls:** The model (Claude/ChatGPT) decides when to call tools based on names, descriptions, and schemas.

**What they are:** Functions that perform actions — create, delete, modify data, or compute results. They can have side effects.

**In this server:**
- `list_notes` — Read-only tool (annotated `readOnlyHint: true`)
- `get_note` — Read-only tool (annotated `readOnlyHint: true`)
- `create_note` — Creates data (annotated `destructiveHint: false`, `idempotentHint: false`)
- `delete_note` — Destroys data (annotated `destructiveHint: true`, `idempotentHint: true`)

### Resources
**Who controls:** The **host application or the user** chooses to attach resources to the conversation. The model does not automatically fetch them.

**What they are:** Read-only data at a fixed URI (e.g., `note://{id}`). Resources have a URI, name, optional title, and MIME type. They are listed via `resources/list` and read via `resources/read`.

**In this server:**
- `note://{id}` resource template — Each note is published as a resource with its content as plain text
- List callback returns all notes with their URIs
- Read callback fetches the note from KV and returns its content

**When to use resources instead of tools:**
- Reference data the user wants to attach deliberately (a note, policy, price list)
- Data the user wants to browse and select, not leave to the model's discretion
- Static or slowly-changing data that benefits from a fixed address

### Prompts
**Who controls:** The **user** explicitly picks a prompt from a menu (often slash-command style).

**What they are:** Named message templates with arguments that generate a conversation starter for the model.

**In this server:**
- `summarize_notes` with optional `tag` argument — Generates a prompt asking the model to use tools and resources to summarize notes

**When to use prompts instead of tools:**
- Reusable procedures the user wants to invoke by name
- Multi-step workflows that guide the model
- **However:** MCP prompts are rarely used today. Most servers now ship reusable procedures as **Skills over MCP** (Step 10), which the model loads when needed and which work better across clients.

---

## Notification Behavior & Isolate Limitation

### How Notifications Work
This server uses the modern MCP 2026-07-28 protocol with `subscriptions/listen`. When a note is created or deleted:

1. The tool callback calls `notifier.resourcesChanged()` (from the module-scope handler)
2. This publishes a `resources_list_changed` event to the **shared `InMemoryServerEventBus`** created by `createMcpHandler`
3. Any client with an active `subscriptions/listen` SSE stream that opted in to `resourcesListChanged: true` receives the `notifications/resources/list_changed` notification

### Isolate-Local Limitation (Critical)
**Cloudflare Workers runs multiple isolates (instances) of your Worker.** Each isolate has its own in-memory `InMemoryServerEventBus`.

- A `subscriptions/listen` connection opens an SSE stream on **one specific isolate**
- `notifier.resourcesChanged()` publishes to the bus **on the isolate handling that request**
- **Only clients connected to the SAME isolate receive the notification**

**Consequences:**
- In local development (`wrangler dev`), there's typically one isolate, so notifications work
- In production, with multiple isolates, a client subscribing on isolate A will NOT receive notifications from note creations on isolate B
- This is a fundamental limitation of in-process event buses

**Solutions (beyond this step):**
- Use Cloudflare Workers KV or Durable Objects for cross-isolate pub/sub (Step 11+)
- Use Cloudflare Queues for fan-out (Step 12+)
- Accept that list-changed notifications are best-effort in a distributed deployment

---

## Why MCP Prompts Are Rarely Used Today

1. **Limited client support** — Not all MCP clients expose prompts to users (some only show tools)
2. **No dynamic discovery** — Prompts are static templates; they can't adapt to context
3. **Skills over MCP (Step 10) are better** — Skills are:
   - Loaded by the model when needed (not user-picked)
   - Composable and chainable
   - Versioned and updateable without client changes
   - Work across all MCP clients that support the skills extension

Prompts remain in the spec but are effectively superseded by skills for reusable procedures.

---

## Windows CMD-Compatible Curl Commands

### Terminal 1: Open SSE Subscription Stream
```cmd
curl -N -H "Accept: text/event-stream" -H "Content-Type: application/json" -d "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"subscriptions/listen\",\"params\":{\"notifications\":{\"resourcesListChanged\":true}}}" http://localhost:8787/mcp
```

**What this does:**
- `-N` — No buffer (stream output immediately)
- `Accept: text/event-stream` — Request SSE
- `subscriptions/listen` — Modern 2026-07-28 method for change notifications
- `resourcesListChanged: true` — Opt in to `notifications/resources/list_changed`
- **No initialize, no session ID, no GET** — Modern protocol is stateless POST-only

### Terminal 2: Create a Note (while Terminal 1 is streaming)
```cmd
curl -X POST -H "Content-Type: application/json" -d "{\"jsonrpc\":\"2.0\",\"id\":2,\"method\":\"tools/call\",\"params\":{\"name\":\"create_note\",\"arguments\":{\"title\":\"Test Note\",\"content\":\"Hello from curl\",\"category\":\"general\"}}}" http://localhost:8787/mcp
```

### Expected Output in Terminal 1
```
event: message
data: {"jsonrpc":"2.0","method":"notifications/resources/list_changed","params":{},"id":"1"}
```

### Limitations for Local Testing
- Works in `wrangler dev` (single isolate)
- In production, delivery across isolates is **not guaranteed** (see isolate limitation above)
- MCP Inspector can also test this: connect to `http://localhost:8787/mcp`, go to Resources tab, click "Listen for changes", then create a note

---

## Test Results Summary

Run with `npm test`:

| Test Category | Tests |
|---------------|-------|
| Tools (existing) | 4 tests — create, list, get, delete with validation |
| Resources | 3 tests — list, read, non-existent error |
| Prompts | 3 tests — list, get without tag, get with tag |
| Notifications | 4 tests — spy on `handler.notify.resourcesChanged` for create/delete success/failure |

All tests use the local simulated KV (no remote configuration).

---

## Architecture Notes

### Module-Scope Handler Pattern
```typescript
// Created ONCE at module level
const handler = createMcpHandler(createServer);

// Capture notifier AFTER creation
notifier = handler.notify;

// Export for testing
export { handler };

// Worker export uses callable handler directly
export default { fetch: handler };
```

- `handler.notify` is the `ServerNotifier` publishing to the shared bus
- Tool callbacks close over the module-level `notifier` reference
- This works because `createMcpHandler` creates the bus at module scope