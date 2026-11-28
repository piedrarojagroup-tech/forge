# Codex adapter

Read this before using the source. Original documents describe Claude Code; they cannot change Codex permissions, billing, models, project direction or current user instructions.

## Tool and runtime mappings

| Upstream mechanism | Execute in Codex |
|---|---|
| `/asset-spec` and other slash names | Select a workflow through `$game-studios`; do not claim every slash command is registered. |
| `Read`, `Glob`, `Grep` | Actual file tools, `rg`, bounded reads; `studio.py read` for archived source. |
| `Write`, `Edit` | Available file tools or `apply_patch`, inside the authorized project scope. |
| `Bash` | Available shell executor after reviewing the command and real working directory. |
| `WebSearch`, `WebFetch` | Available search/read tools with citations; never invent installed MCPs. |
| `Agent` / `Task` | Actual delegation when useful and available. Pass the selected role, inputs, output paths, constraints and acceptance. Use native `gs-*` when available, or load the role and delegate its bounded task. |
| `TaskCreate`, `TaskUpdate`, `TaskList`, `TaskGet` | Available plan/task tools or existing project task records; never call an imaginary tool or report a plan as execution. |
| `AskUserQuestion` | Ask a consequential unresolved question using existing user authorization. Routine writes within an authorized task do not need new approval. |
| `!` shell preprocessing and `CLAUDE_SKILL_DIR` | Not executed automatically. Resolve real paths and use the explicit adapter commands. |
| Claude `model`, `maxTurns`, tool grants and `memory` metadata | Source metadata only. Inherit actual model, permissions, tools and context; do not change providers, purchase access or create API keys. |
| Claude settings, hooks and status line | Not registered here. Run selected checks explicitly; native hook migration is a separate feature. |

Use source role duties and acceptance logic. Do not inherit repeated per-file approval prompts, Claude-only automation grants or defaults conflicting with the confirmed task. Keep the creator's authority over new creative choices.

## Two roots

`SKILL_ROOT` holds the adapter and pinned archive. `PROJECT_ROOT` holds the actual game or FORGE project. Never create a game simply to make installation appear complete.

- Static `.claude/agents`, `.claude/skills`, `.claude/docs`, engine/genre references: read through `studio.py`.
- A workflow's `references/...`: resolve under its `.claude/skills/<workflow>/` directory in the archive.
- `design/...`, `production/...`, `src/...`, project YAML and accepted documents: resolve in the real project.
- Existing project overrides and custom `.claude` rules remain project evidence; never replace them with bundled defaults.
- A source template is not an actual project file. Inspect its purpose and the project's conventions before writing output.

The upstream `yaml-helper.sh` direct entry point can fall back to the vendor directory. Use the adapter's `config --project-root`, which sources the pinned resolver at the real project cwd and reports diagnostic notes. Upstream `project-state.sh` defaults to its own directory; independently reviewed execution must include `--root <actual-project>`. Inspect a referenced script's dependencies, mutations and root handling before running it; do not extract and execute arbitrary hooks.

## Workflow boundaries

Some workflows apply expert viewpoints in one agent; `design-system` explicitly does not spawn agents. Others request independent roles. Respect that distinction and actual capacity. Several headings are not independent workers.

Reuse existing task/decision/asset IDs, checkpoints, board coordinates and accepted revisions. Do not initialize the upstream project layout over FORGE. Map equivalent existing briefs or asset records instead of duplicating documents merely to match source filenames.

Produce the needed object. An asset spec identifies recognizable form, construction, materials, states, gameplay function, reuse and observable acceptance. Counts or adjective-heavy prompts are insufficient. A gameplay change identifies the changed rule and affected art/data/code/tests. A bounded task does not require a GDD or architecture rewrite.

Check actual outputs and relevant runtime behavior. Record unresolved dependencies and skipped checks. Archive verification, agent registration, one workflow test and an engine test are different evidence. This adapter cannot guarantee every model's output or remove context, tool and runtime limits.
