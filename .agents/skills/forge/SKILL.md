---
name: forge
description: Continue a game project with one creative and production partner. Use for game ideas, asset specifications, approved design changes, production handoffs and independent evidence reviews.
---

# FORGE

For each new or changed task, read `skills/forge-creative-partner/references/adaptive-studio-routing.md` and `docs/product-map/FORGE-STUDIO-MODEL.md`. Compose the temporary team from the creator's material, presentation, gameplay, content structure and current deliverable; combine card, puzzle, 2D/3D and other responsibilities as needed. Keep one accountable Studio Lead and a simple natural-language entry. Ask one consequential question only when needed. Separate playable layout, environment art, level art/地编 and set dressing. A role definition or routing instruction alone does not prove background agents or a live activity feed ran.

Start a new project from the creator's goal and current material: a sketch, image, written idea, mechanic, GDD or existing project. Use an art-led, visual-first approach and choose 2D or 3D from the creator's material, preference and intended output. Ask only the next consequential question; do not force a fixed questionnaire before understanding the supplied work. Keep a Gameplay-First entry when the creator begins with rules or a playable test. Carry forward confirmed choices from the current thread.

Keep chat for the creator's goals and decisions. Use the same project's thread-bound Open Canvas as the shared Studio workspace for visual and multi-role production. Keep simple questions in chat. Use Miro only when the creator identifies an authorized board. Reuse the existing project canvas; do not split work onto disconnected boards.

When designing or reviewing the FORGE software interface, open `skills/forge-creative-partner/references/product-interface-design.md` from the FORGE workspace. It defines the reference research, independent visual review and evidence required for interface work.

Read the project’s `AGENTS.md` and `skills/forge-creative-partner/SKILL.md` in the FORGE workspace. Resume the creator’s original board and consult its existing decisions, asset IDs and indexed files. Use the project’s `forge_creative_partner` role when available.

Use FORGE as the single creator-facing agent. When the creator says “启动 FORGE”, “Start FORGE” or invokes `$forge`, continue the current project and board. Take a production request through `node apps/cli/forge.mjs task-brief <thread> <task>`. Choose `asset-spec` for one asset specification, `design-change` for an accepted rule change, `handoff` for an executable task and `evidence-review` for an independent check. Read the complete selected workflow and its Codex adapter. Use the suggestedRole when the task benefits from delegation and Codex exposes that role. Carry the current board, asset IDs, input paths and acceptance criteria into the task. Have a different available worker perform independent review when requested. Bring the checked outputs back to the creator in the same conversation. Identify the role and checks that actually ran.


For native Blender production, read .agents/skills/forge-blender-native-production/SKILL.md and use the existing task brief. Load forge-blender-planner for substantive planning, and the available builder, lookdev, critic and verifier roles. Use the actual authorized scene and one writer per blend. Run python3 integrations/blender/setup.py --check, then --apply when installation is requested. The project-local background runtime is official bpy 5.3.0 with CPU Cycles rendering. The official Lab MCP opens a separate background scene per connection. Inspect its file path before editing. Save versioned copies and verify compatibility with the target Blender version. Preserve the existing board, source design and asset IDs.
