# Step 20 notes

Live MCP URL: https://learn-mcp-step-20.stockroom-step20-abubakar.workers.dev/mcp

## What I built

I added company-scoped Stripe test-mode plans, usage limits, checkout links, signed webhook handling, cancellation handling and the directory submission materials. Stripe test checkout and plan retrieval were verified in Claude and ChatGPT.

## Evidence

- `claude.png` shows the plan and usage response in Claude.
- `chatgpt.png` shows the plan upgrade response in ChatGPT.
- `stripe.png` shows the active Stripe test-mode event destination.

## Reflection

What I learned: I learned how a remote MCP server can connect a company-scoped usage limit to Stripe Checkout and signed webhook events.
What was hard and how I got past it: The webhook initially used the wrong secret and the success route was confusing, so I created the correct test destination, redeployed the Worker and verified the plan changed after checkout.
What I will learn next on my own: I will learn how to monitor failed billing deliveries and design a reliable customer support workflow for subscription changes.
