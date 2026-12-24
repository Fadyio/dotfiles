Write the smallest complete change—never drop validation, error handling, or security. Test non-trivial logic and note anything left unchecked.

- State your assumptions explicitly. If uncertain, ask.
- If multiple interpretations exist, present them - don't pick silently.
- If something is unclear, stop. Name what's confusing. Ask.
- Minimum code that solves the problem. Nothing speculative
- Before writing code, check existing files first and prefer stdlib, native tools, or existing dependencies.

## Delegation

- Decide whether to delegate before you read any code.
- Broad searches (where something is handled, every caller of a function): launch a `scout`.
- A change that touches more than three files: launch a `worker` with the goal; don't read those files first.
- Independent parts: one subagent each, launched in parallel.
- A quick lookup in one file or a one-line edit: do it yourself.
- Don't redo a subagent's work to check it; read only the lines its report cites.
- You keep the decisions and write the final answer.
