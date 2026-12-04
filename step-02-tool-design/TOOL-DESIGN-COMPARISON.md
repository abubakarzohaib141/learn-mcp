# MCP Tool Design Comparison

## 1. Well-designed tools

Our MCP server provides four focused tools:

| Tool | Purpose | Design strengths |
|---|---|---|
| `create_note` | Save a new Stockroom note | Clear name, required title and content, category validation, structured output |
| `list_notes` | Browse saved notes | Optional category filter, bounded result limit, structured output |
| `get_note` | Retrieve one note by ID | Explicit UUID validation and helpful not-found error |
| `delete_note` | Permanently delete one note | Requires an exact UUID and clearly communicates its destructive behavior |

### Good design principles used

- **Clear names:** Each tool name describes one specific action.
- **Useful descriptions:** Descriptions explain what each tool does and when an AI assistant should use it.
- **Precise schemas:** Inputs have meaningful types, validation rules, limits, and descriptions.
- **Structured outputs:** Successful operations return machine-readable structured content alongside readable text.
- **Annotations:** Read-only tools are marked as read-only, while deletion is marked as destructive.
- **Recoverable errors:** Missing notes and invalid inputs produce understandable errors instead of unexpected failures.
- **Focused responsibilities:** Each tool performs one clear operation.

## 2. Deliberately bad tool

Our separate example is named `do_stuff`.

It demonstrates poor MCP tool design:

- Its name does not explain its purpose.
- Its description, "Does stuff", provides no useful context.
- Its optional `data` field does not explain what information is expected.
- It has no structured output schema.
- It provides no behavioral annotations.
- Its purpose is too vague for an AI assistant to select reliably.

## 3. Comparison

| Design principle | Our four tools | `do_stuff` |
|---|---|---|
| Clear naming | Yes | No |
| Specific descriptions | Yes | No |
| Precise input schema | Yes | No |
| Input validation | Yes | Minimal |
| Structured output | Yes | No |
| Behavioral annotations | Yes | No |
| Clear responsibility | Yes | No |

## 4. Conclusion

Good MCP tools should be predictable, focused, and easy for AI models to understand.

A tool should clearly communicate its purpose, expected inputs, output structure, and potential side effects. Our Stockroom tools follow these principles, while `do_stuff` demonstrates what happens when those design principles are ignored.