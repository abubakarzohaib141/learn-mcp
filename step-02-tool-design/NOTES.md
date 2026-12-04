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

1. I learned how to design MCP tools with clear names, descriptions, input schemas, structured outputs, and annotations so AI assistants can select and use them correctly.
2. The challenging part was setting up Cloudflare KV and making sure the notes persisted between requests. I got through it by configuring the KV namespace, testing each tool in MCP Inspector, and fixing issues along the way.
3. Next, I want to learn how MCP resources and prompts work and how they can make AI applications more useful.