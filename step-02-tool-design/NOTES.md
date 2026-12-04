# Step 02 — Designing Good MCP Tools

## Live MCP Server

https://learn-mcp-step-02.abubakarbinzohaib.workers.dev/mcp

## Project Overview

Built a Stockroom Notes MCP server using TypeScript, the MCP SDK, Cloudflare Workers, and Cloudflare KV.

The server allows AI assistants to create, list, retrieve, and delete saved notes.

## Implemented Tools

| Tool | Description |
|---|---|
| `create_note` | Create and permanently save a note |
| `list_notes` | List notes with optional category filtering |
| `get_note` | Retrieve a note using its unique ID |
| `delete_note` | Delete a note using its unique ID |

## Technical Features

- Cloudflare KV for persistent note storage
- Zod schemas for input validation
- Structured outputs alongside readable text
- Tool annotations, including read-only and destructive hints
- Helpful errors for missing notes and invalid inputs
- Separate example demonstrating poor tool design
- Automated tests using Vitest and the Cloudflare test environment

## Testing Results

- TypeScript typecheck: Passed
- Automated tests: 4/4 passed
- MCP Inspector: All four tools tested
- Production deployment: Successful
- Claude: Successfully connected and tested
- ChatGPT: Successfully connected and tested
- Create, list, retrieve, and delete operations: Verified

## Screenshots

- `claude.png` — Claude MCP integration
- `chatgpt.png` — ChatGPT MCP integration

## Three Reflections

1. I learned that good tool names and descriptions help AI assistants understand which tool to select.
2. I learned how Cloudflare KV keeps data persistent even when a Worker handles separate requests.
3. I learned that testing MCP tools with different