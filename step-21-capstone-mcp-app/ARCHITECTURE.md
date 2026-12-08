# Step 21 architecture boundaries

- `src/index.ts` owns MCP registration, authentication hand-off and request routing. It does not contain SQL or open database connections.
- `src/tenant.ts` is the only module that resolves the verified company, user and role for a request.
- `src/tenant-router.ts` chooses the shared or dedicated Hyperdrive binding. `src/database.ts` owns business transactions and row-level security setup.
- Tool modules validate input with Zod and call tenant-scoped helpers; a tool never accepts `orgId`, `userId` or a database binding from model input.
- `src/observability.ts` owns structured tool logs and trace-span records. Logs contain identifiers and timings, never tokens, connection strings or full business payloads.
- `scripts/` may use owner-only migration credentials for schema work; Worker source must not import migration secrets.

The architecture check enforces the most important boundary automatically: database-driver imports stay in the database layer.

