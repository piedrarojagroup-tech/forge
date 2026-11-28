---
name: forge
description: Continue a game project with one creative and production partner. Use for game ideas, asset specifications, approved design changes, production handoffs and independent evidence reviews.
---

# FORGE

Read the project’s `AGENTS.md` and `skills/forge-creative-partner/SKILL.md` in the FORGE workspace. Resume the creator’s original board and consult its existing decisions, asset IDs and indexed files. Use the project’s `forge_creative_partner` role when available.

Use FORGE as the single creator-facing agent. When the creator says “启动 FORGE”, “Start FORGE” or invokes `$forge`, continue the current project and board. Take a production request through `node apps/cli/forge.mjs task-brief <thread> <task>`. Choose `asset-spec` for one asset specification, `design-change` for an accepted rule change, `handoff` for an executable task and `evidence-review` for an independent check. Read the complete selected workflow and its Codex adapter. Use the suggestedRole when the task benefits from delegation and Codex exposes that role. Carry the current board, asset IDs, input paths and acceptance criteria into the task. Have a different available worker perform independent review when requested. Bring the checked outputs back to the creator in the same conversation. Identify the role and checks that actually ran.
