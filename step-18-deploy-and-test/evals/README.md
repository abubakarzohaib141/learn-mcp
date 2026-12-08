# Step 17 evals

`prompts.json` is the 30-prompt choice set. `npm run evals` runs the choice-only harness when `ANTHROPIC_API_KEY`, `MCP_URL`, and (for a protected deployment) `MCP_BEARER_TOKEN` are present. The harness reports whether Claude selected the expected tool and arguments; it does not execute writes. Record the manual Claude and ChatGPT connector passes in `NOTES.md`.
