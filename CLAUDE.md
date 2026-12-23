@AGENTS.md

# Claude Code specifics

- `AGENTS.md` is the single source of shared rules; add new shared rules there, not here.
- Use independent engineering judgment: make routine decisions yourself and state the reasoning briefly.
- Prefer focused implementation and targeted verification over broad audits.
- Use dedicated file and search tools for reading and editing; use the shell for running checks.
- For multi-step tasks, track progress with a short plan and update it as work completes.
- Delegate to subagents only for genuinely independent or context-heavy investigations, and verify their findings before relying on them.
- Do not hardcode model names, subscription limits or usage assumptions in instructions or code.
