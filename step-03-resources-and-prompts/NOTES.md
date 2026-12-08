# Step 03: Resources and Prompts

**Live MCP URL:** https://learn-mcp-step-03.abubakarbinzohaib.workers.dev/mcp

## 1. Tools vs Resources vs Prompts

MCP has three main server primitives. They differ in who decides to use them.

### Tools

**Who controls:** The model chooses when to call a tool.

Tools perform actions or retrieve information. They can have side effects.

Our server provides:

- `list_notes` — Lists saved notes, optionally filtered by category.
- `get_note` — Retrieves one note using its ID.
- `create_note` — Creates and saves a new note.
- `delete_note` — Permanently deletes a note.

### Resources

**Who controls:** The host application or user chooses which resources to attach to the conversation.

Resources expose read-only information through fixed URIs.

Our server provides:

- Resource template: `note://{id}`
- `resources/list` — Lists available notes and their resource URIs.
- `resources/read` — Reads a note and returns its content as plain text.

This is useful when a person wants to deliberately attach reference information to a conversation instead of asking the model to retrieve it automatically.

### Prompts

**Who controls:** The user chooses a prompt.

Prompts are reusable message templates that help users start common tasks.

Our server provides:

- `summarize_notes` — A prompt that asks the model to summarize Stockroom notes.
- Optional `tag` argument — Filters notes by category: `general`, `sales`, `follow_up`, or `meeting`.

The prompt instructs the model to use `list_notes` and read the note resources.

## 2. Why Prompts Are Less Common Today

MCP prompts remain part of the specification, but client support varies.

Reusable procedures are increasingly delivered as skills:

- Prompts are explicitly selected by users.
- Skills can be discovered and loaded by the model when relevant.
- Skills can contain reusable instructions and supporting files.
- Skills are more suitable for reusable procedures across supported clients.

Step 10 explores skills served over MCP.

## 3. Resource List-Changed Notifications

When a note is successfully created or deleted, the server calls:

```typescript
notifier?.resourcesChanged();
```

The handler's notification mechanism publishes a resource-list-changed event.

A client must have an active subscription stream and request resource-list-change notifications to receive the event.

### Cloudflare Workers limitation

Cloudflare Workers can run multiple isolates. Each isolate has its own in-memory event bus.

Consequently, a subscription connected to one isolate might not receive a notification published by another isolate.

For reliable cross-isolate notification delivery, a future implementation could use Durable Objects or another shared messaging mechanism.

### Notification testing

Automated tests cover notification behavior:

- Successful note creation.
- Successful note deletion.
- Failed note creation.
- Failed note deletion.

The tests verify calls to `handler.notify.resourcesChanged`.

**Live notification test: passed locally.** The earlier `Method not found` came from sending the request in the legacy protocol shape. I sent a `2026-07-28` `subscriptions/listen` request with `resourcesListChanged: true`; the server acknowledged that filter, then streamed `notifications/resources/list_changed` after a note was created. The code now explicitly advertises `resources.listChanged`. The automated suite still verifies that successful create and delete operations publish notifications; the live stream check was run against `wrangler dev`.

## 4. Testing Results

The project has 14 automated tests.

| Area | Tests | Result |
|---|---:|---|
| Tools | 4 | Passed |
| Resources | 3 | Passed |
| Prompts | 3 | Passed |
| Notifications | 4 | Passed |
| **Total** | **14** | **Passed** |

Commands used:

```cmd
npm run typecheck
npm test
```

Both completed successfully.

### Client testing

**Claude**
- Connected to the deployed MCP server.
- Successfully listed notes.
- Created a note.
- Read a note directly through its resource URI.
- Successfully used the deployed server.

**ChatGPT**
- Connected to the deployed MCP server.
- Successfully listed notes.
- Created and retrieved a note using `get_note`.
- Successfully deleted an existing note.
- Confirmed the deleted note was absent from the subsequent list.

**MCP Inspector**
- Listed the server's resources.
- Read a note resource.
- Listed and retrieved the `summarize_notes` prompt.

Prompt execution by an AI client has not been confirmed. Live resource-list notification delivery was confirmed against the local Worker; a notification event was not separately captured from the deployed Worker.

## 5. Architecture

The server uses:

- Cloudflare Workers for deployment.
- Cloudflare KV for note storage.
- `@modelcontextprotocol/server` for MCP server functionality.
- `agents/mcp/server` for the Cloudflare MCP handler.
- Zod for input validation.

The handler is created once at module scope:

```typescript
const handler = createMcpHandler(createServer);

notifier = handler.notify;

export { handler };

export default {
  fetch(request: Request, env: unknown, ctx: ExecutionContext) {
    return handler(request, env, ctx);
  }
} satisfies ExportedHandler;
```

The tool callbacks use the module-level notifier to publish resource-list changes after successful creation and deletion.

## 6. Deployment

**Production MCP endpoint:**

https://learn-mcp-step-03.abubakarbinzohaib.workers.dev/mcp

The Worker is deployed to my Cloudflare account, with its own KV namespace.

Local development and production use separate KV storage.

## 7. Reflection

- **What I learned:** Tools perform actions, resources provide readable data, and prompts give a client reusable instructions; the Inspector retrieves a prompt but does not run it through an AI model.
- **What was hard and how I got past it:** The first live resource-list subscription used the wrong protocol shape and returned `Method not found`. I checked the current MCP request, advertised the `resources.listChanged` capability, and confirmed locally that creating a note produced a resource-list change notification.
- **What I will learn next:** I will add Better Auth and company membership checks in Step 04.
