# Step 15 sales events

Live MCP URL: https://learn-mcp-step-15.mcp-459.workers.dev/mcp

Project defence video: https://youtu.be/tpkn0TZD85I?si=_FWfl-aR2AsZqsq6

`order.created` contains an order ID and date. `sales.threshold_reached` contains the month, revenue in USD and threshold in USD. New orders save the outbox entries in the same transaction. A scheduled scan sends undelivered events to the queue. The consumer marks each event visible with a unique per-company cursor, so redelivery is harmless.

Stockroom offers polling. Each client retains its cursor, and a poll checks the current company membership through the normal MCP entry point. Postgres stores the durable outbox and cursor, so there is no server-side subscription registry to fan out or maintain. Push and webhook delivery would need durable subscriptions and a revocation policy.

To test, set a small positive sales threshold and create a demo order in a month with no previous orders. After a delivery scan, use `list_recent_events`. Expect both event types if the amount reaches the threshold. From another company, run the same tool and check that neither event is visible. You can pass the first `events/poll` cursor back to Inspector to see only new events.

Apply migration 013 to both databases and provision the Step 15 queues, including the events queue. Deployed client support has yet to be tested. See the [MCP client support matrix](https://modelcontextprotocol.io/extensions/client-matrix).
