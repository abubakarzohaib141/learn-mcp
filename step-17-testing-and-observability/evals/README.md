# Step 17 evals

`prompts.json` is the canonical 30-prompt set. `npm run evals` runs the automated choice-only harness when `ANTHROPIC_API_KEY`, `MCP_URL`, and (for a protected deployment) `MCP_BEARER_TOKEN` are present. The harness checks whether Claude selected the expected tool and arguments; it does not execute tools or writes. Record manual client results in `claude-manual.md` and `chatgpt-manual.md`; use the step's `NOTES.md` for the reason an automated run was skipped and the learner's reflection.
