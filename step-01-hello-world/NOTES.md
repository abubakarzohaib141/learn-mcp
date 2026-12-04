
# Step 01 — Hello World

Live MCP URL: https://learn-mcp-step-01.abubakarbinzohaib.workers.dev/mcp

## What I built

A remote MCP server using TypeScript, Cloudflare Workers, and Streamable HTTP.

It provides two tools:

- `greet`: Accepts a name and returns a greeting.
- `get_time`: Accepts an optional IANA timezone and returns the current date and time.

## How to run locally

```bash
cd step-01-hello-world
npm install
npm run dev
```

The local MCP endpoint is:

http://localhost:8787/mcp

## How to test

Run the tests:

```bash
npm test
```

Run the TypeScript type check:

```bash
npm run typecheck
```

The concurrency test verifies that 20 independent tool calls return the correct greeting.

## How to deploy

```bash
npx wrangler login
npm run deploy
```

The deployed server is available at the live MCP URL above.

## Client testing

- Claude: Connected successfully. Tested `greet` and `get_time`.
- ChatGPT: Connected successfully. Tested `greet` and `get_time`.

## Reflections

What I learned: I learned how remote MCP servers work and how to connect my own tools to Claude and ChatGPT.

What was hard and how I got past it: Setting up the MCP Inspector and connecting the remote server was challenging, but I worked through the configuration and tested the deployed endpoint.

What I will learn next on my own: I want to learn how to design better MCP tools with useful schemas, clear descriptions, and reliable error handling.
