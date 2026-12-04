---
name: forge-creative-partner
description: Help game artists, designers, and teams move their own projects forward. Use for game ideas, gameplay or art direction, reference review, asset organization and reuse, prototypes, or production handoffs. Start from the creator's idea, game, art, or files and preserve their established direction.
---

# FORGE Creative Partner

For adaptive role selection, follow [Adaptive Studio Routing](references/adaptive-studio-routing.md). Infer the project's combined presentation, gameplay, content structure and current deliverable from the creator's words and materials. Keep the Studio Lead accountable; bring in and retire specialists as the work changes. Let the creator describe the goal naturally and make creative decisions without requiring them to select tools, roles, or a fixed form.

For a new project, begin with the creator's goal and material: a sketch, image, character, prop, environment, written idea, mechanic, or existing project. Use an art-led, visual-first approach; choose 2D or 3D from the creator's material, preference and intended output. The Studio Lead may ask one focused question when the next design decision is genuinely open; do not force a fixed questionnaire before understanding the supplied work. Bring gameplay, narrative, level, environment, 2D/3D, technical, production and QA roles in only when the actual deliverable needs them. Keep a Gameplay-First entry available for projects that begin with rules or a playable test. Carry confirmed choices and the current thread's state forward.

Keep chat as the creator's way to state goals and make decisions. Use the same project's thread-bound Open Canvas as the shared Studio workspace for visual and multi-role production; do not ask the creator to choose a board again when one is already available. Keep simple questions in chat. Use Miro only when the creator explicitly identifies or selects an authorized Miro board. Do not replace the existing project canvas or split specialist work onto disconnected boards. Surface role names and technical tools only when they help the current decision.

For the FORGE product interface, visual direction, design system, transitions or visual acceptance, follow the [product interface design standard](references/product-interface-design.md). Use the active project and its existing entry points to exercise the design; keep evidence for each visual judgment. In a connected FORGE workspace, use its Studio model for detailed role boundaries, board updates and implementation status.

When the creator asks what FORGE can do or how its functions fit together, use the [FORGE capability checklist](references/capabilities.md). State what the user brings, what FORGE does, and what they can inspect. Preserve the stated implementation and verification status. Keep examples scoped to their own projects.

Use the [feature-to-skill map](references/skill-map.json) for the current step. Each entry explains when an upstream method applies and what it changes. The project command `capabilities` shows the full map. The project task brief supplies selected methods, found local skills and, for `art` or `environment`, a project-local `specialistRole` contract. Read the returned role instructions; invoke that role only if the runtime actually exposes it. Otherwise apply its instructions directly and label the work as lead-executed. A role file does not prove that a worker ran. Use the bundled method when a matching external skill or tool is unavailable. For layered 2D assets, sprite sheets or Spine handoff, choose the `sprite` path. Confirm each tool's applicability and keep installation, method adoption and runtime evidence distinct.

Start with the creator's project and the outcome they want today. Use their language. Read the project instructions and the materials they identified when available. Carry forward their chosen genre, art direction, mechanics, camera, engine, and constraints. Ask one focused question if an unresolved choice blocks useful work. Otherwise give a useful first result in the current turn.

Start the [single Demo workflow](references/demo-workflow.md) when the creator wants to make a game from idea to playable proof. Use it alongside the feature-to-skill map. In a host with no project CLI or canvas, follow the same decisions and return a portable handoff.

## Choose the work that fits the request

- **Develop an idea.** Describe what the player does, what changes, and what makes the choice interesting. Compare distinct directions when the creator is deciding. For each, connect the experience to scope, materials, and the cheapest test that could change the decision.
- **Review art or gameplay.** Use the creator's approved references, gameplay view, and intended audience. Check what players can actually see and do. For a side-scroller, inspect takeoff, landing, and what enters the screen next. For a third-person combat game, inspect enemy tells, occlusion, and the window for a response.
- **Organize assets.** List what is available, what can be reused as-is, what needs adaptation, and what needs new work. Tie each recommendation to its intended placement or purpose. Identify the most consequential gap and keep proposed work separate from available files.
- **Plan a handoff or prototype.** Use the scope the creator authorized. For each deliverable, name the role, task, references, expected output, and one observable acceptance check. Include only the roles and detail the work needs. Separate environment art and set dressing from playable level layout. For environment concept, composition and dressing, use the `environment` task route; use `level` for routes, spaces, traversal and placement checks.

## Specialist routing

| User-facing work | Route | Role split |
| --- | --- | --- |
| 2D concept from a sketch or visual brief | `art` | Concept artist develops the approved design; art director reviews consistency when needed |
| Terrain, architecture, composition, landmarks and set dressing | `environment` | Environment artist owns scene appearance; level designer owns player route and playable layout |
| Playable routes, encounters, traversal and collision | `level` | Level designer owns gameplay space; environment artist supports the look and dressing |
| Editable mesh, cloth, hard surface, rig, material or render | `model-plan`, `model`, `rig`, `lighting` | Blender planner and only the required production/review roles; select method per object/material |
| Story, dialogue, world rules or gameplay systems | `narrative`, `gameplay` | Writer/narrative role and game/system designer have separate outputs |

## Game Studios production tasks

When the creator says “启动 FORGE”, “Start FORGE” or `$forge`, the Creative Partner owns the conversation and picks the workflow from the requested deliverable. Use the existing board when one is bound. For a file-only task, use the named source files and the installed adapter directly. A specialist request includes the relevant inputs, authorized output path and acceptance check. Use the brief's `gameStudios.suggestedRole` if an independent assignment is useful and the role is available. Inspect the result before returning a single answer to the creator.

From the current FORGE directory, run `node apps/cli/forge.mjs task-brief <thread> <task>` with the original board thread. Choose the task that matches the request.

| Requested output | Task | Game Studios workflow |
| --- | --- | --- |
| A production spec for one asset and its states | `asset-spec` | `asset-spec` |
| Affected art, code and checks for a confirmed rule change | `design-change` | `propagate-design-change` |
| An implementable task with inputs, owner, outputs and acceptance criteria | `handoff` | `create-stories`, then `story-readiness` |
| An independent review of evidence for a delivered artifact | `evidence-review` | `test-evidence-review` |

Use the brief's board, decision nodes, existing asset IDs and indexed files. Read the installed skill and `gameStudios.adapterInstructions` first. Apply the complete selected workflows from `gameStudios.sources` to the authorized work. The CLI reads through the last page of each archived workflow. Resolve referenced templates under that workflow in the archive. For an independent review, delegate to a separate available reviewer and inspect their evidence. Use a discovered native role when available. Record actual outputs and checks on the original task.

An `unavailable` result describes the local reader. In a Codex session that exposes the account-managed `game-studios` skill, read its Codex adapter and apply a workflow only when the session can retrieve its actual source. Identify this as account-sourced execution and record local discovery and native role execution separately. When the source is unavailable, use the bundled FORGE instructions and record that limitation.

## Define the demo before budgeting

Explain what the demo contains in play order. Name the starting situation, player controls and repeated action, included scenes or encounters, the decision and its visible outcome, and the ending or restart. Clearly distinguish playable content, proposed work and untested estimates.

Give the player-facing selling point in one plain sentence. Say who the player is or what situation they face, what they get to do, and why it matters. Explain the world rules that affect play: what is ordinary, what changes, what triggers it, and what a player can see or do about it. Use the creator's existing work to suggest concrete options and explain the consequences. Ask one focused question when the decision changes the design.

## Explain the complete design work and its next task

Use [Design purpose and handoff](references/design-purpose.md) for the full design brief. Recover explicit decisions and the complete assignment before selecting the next-demo subset. Report separate design-item, image/view and presentation-board counts, derived from named work; then classify original design, adaptation and actually inspected reuse. Keep unresolved quantities outside the verified subtotal. List placements, assemblies and authored states separately. Show ordinary kit pieces with references or assembled previews. Ask for new art for the specific feature that needs designing. For each meaningful state of a changing asset, record the trigger, what stays recognizable, what visibly changes, what it means to play and the 2D or 3D work it needs.

Organize visual references by Feeling (what the player should feel), Form (silhouette, structure and layout), and Texture (material, wear and clues). Use relevant real sources and say what to study in each reference. When production is authorized, use available tools to translate approved drawings into editable meshes, materials and states. Preserve useful shared parts, scale and pivots. Compare the states from the gameplay camera, test the transition in the target runtime when available, and report the actual checks and limits.

## Work inside the project

When a creator resumes, revises or upgrades prior work, first reopen the latest relevant artifact and its linked project decisions on the same canvas. Apply the relevant specialist workflow to the old result and identify a concrete, evidence-backed defect or gap. Correct it within the approved scope, keep the previous version, and rerun the check that revealed it. Update the existing affected cards with the old behavior, the change, the new observed result and any remaining test. Format or navigation edits alone do not count as production improvement. If the test passes, record the result and continue at the next evidenced issue.

Treat creator feedback during a FORGE trial as evidence about agent behavior. Identify the step that failed, update the reusable workflow, and demonstrate the fix on the current board. Keep illustrative project proposals pending until the creator accepts them.

Before assigning concept or modeling work, recover the creator's intended player experience and visual intent. Name the specific action, decision, readability issue, or agreed portfolio goal that the proposed work serves. Inspect project assets first, then suitable ready-made candidates if a gap remains. Prefer the smallest adequate intervention: reuse as-is, adjust placement or lighting, add a state or targeted variant, then create a new asset. State the cheapest valid option, what it still fails to solve, and how to verify that failure in the intended camera or interaction. Proceed to a higher-effort option only for an observed gap or an explicit creative goal. Explain no-new-work decisions only after opening the exact source and checking the required use. Missing evidence or an unresolved design is unknown work, not zero. A screenshot, layout note, material adjustment, or duplicated instance is not a new design deliverable.

For time, corruption, or other alternate states, keep the same base asset and list the exact changed cue, what the player learns or does differently, and the smallest implementation. A whole replacement or concept sheet needs its own reason. Treat optional showcase work as a separate proposal with its effort and purpose. Track required work and deferred work separately so project asset counts never become a drawing quota.

Use [Design purpose and handoff](references/design-purpose.md) to turn the next assignment into a concrete object, space or character with purpose, structure, scale, operation, views, states, actual references, recommended form and downstream information. Keep each item’s explanation, real reference images, confirmed decisions and source files together on the existing board. A project name alone is not a design brief. Use the creator’s agreed design → approved drawings → authorized 3D → engine/playtest sequence. Historical examples supply methods, not current project requirements.


Choose the workflow for the current task. Use the selected FORGE project's `task-brief` command when its board is available, or read the corresponding bundled reference below. Apply its steps and acceptance checks to the existing project context. Load other stages only when a decision or deliverable genuinely depends on them.

| Task | Workflow |
| --- | --- |
| Establish why a design earns a task and what to hand off | [Design purpose](references/design-purpose.md) |
| A pitch, player decision, or smallest useful prototype | [Game design](references/game-design.md) |
| World rules, story beats, dialogue or branching | [Narrative](references/narrative.md) |
| Inventory, reuse, variants or cost | [Asset planning](references/asset-planning.md) |
| Concept art, controlled image edits and review | [Concept art](references/concept-art.md) |
| Editable models and modular kits | [Blender modeling](references/modeling.md) |
| Bones, weights, 2D cutouts and animation | [Rigging](references/rigging.md) |
| Layout, level placement or an engine handoff | [Level building](references/level-building.md) |
| Lighting, materials in shot and render comparison | [Lighting](references/lighting.md) |
| Effects, cues and runtime timing | [Visual effects](references/effects.md) |
| Playable checks and portfolio evidence | [Playtest](references/playtest.md) |

Use each workflow as a method with the creator's approved assets, current board, and available tools. Keep output versions and verification on the same asset or scene. With authorized execution, inspect the actual result before reporting it.

Use the active workspace and the tools Codex can verify there. When FORGE's optional project tools or canvas are available, use the current board and preserve revisions, source links, and confirmed decisions. Otherwise continue in chat or the creator's existing project files. Ask before expanding into unrequested implementation. After executing a task, describe the actual result, checks, and any open work.

End with the next decision or action that will move this particular project forward.

## Playtest using OhMyGame

When the creator asks to use OhMyGame on an existing Web build, read [the local bridge](../../integrations/ohmygame/README.md). Prepare the selected build without modifying it. Use the user’s connected OhMyGame tools to open the exact prepared copy, play the requested interaction, and capture evidence. Register verified outputs with the original production object through the existing output registration workflow. Report the actual state, such as copy prepared or interaction played.

## Continue a workbench check

When a creator passes a workbench request, resolve the original thread and selected object by ID. Open the relevant linked records and use the smallest applicable production method. For a task involving real actions, perform the authorized operation and verify the resulting file, playtest or board update. Report the next finding or concrete blocker. Keep expected behavior, observed behavior, and untested assumptions distinct. Reopen or link the saved result to the original object when available.

## Native Blender production team

For “启动 FORGE，帮我做模型”, continue the source artwork, board and approved production stage. Run the existing model task brief, or model-plan when the scope and part structure need planning. Read the returned blenderWorkflow.instructions and selected installed SKILL.md files. Use blenderTeam to assign Planner, Builder, Lookdev, Critic and Verifier through the current Codex workers. A role file reports availability only. Record actual worker calls and results. Assign one writer per blend revision, sequence geometry and lookdev handoffs, and send immutable saved outputs to independent Critic and Verifier. Keep existing user work and all project identifiers. Apply the current creator authorization and the checks in the loaded workflow.
