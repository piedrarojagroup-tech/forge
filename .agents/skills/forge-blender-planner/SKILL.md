---
name: forge-blender-planner
description: Plan and route native Blender production from a creator's approved sketch, model or reference. Use before substantial modeling, sculpture, scene building, material or lookdev tasks, and for diagnosing a failed asset. Preserve design and turn it into executable tasks with review evidence.
---

# FORGE Blender Planner

Read the current task-brief and board's approved design, asset IDs, versions and actual source files. Preserve the creator's requested output (for example, editable 360-degree model rather than a single concept image). Treat unconfirmed material/side/back dimensions as assumptions, not approvals. A local modification must not restart the whole design or the game questionnaire.

## 1. Inspect and choose a method
- Confirm actual Blender executable/version, connected tools and applicable installed skill files. Distinguish unavailable, installed, version-compatible and runtime-tested. No Meshy, Tripo or other external generative 3D services; no new billed model APIs. Use approved existing or licensed assets when appropriate, not a fabricated stand-in.
- Record the reference(s), protected silhouette/gesture/parts, intended use, target scale and camera. For each missing view, state the minimal inferred geometry and how it will be checked. Escalate only design-changing unknowns.
- Separate new designs, reused masters, adapted assets, placements and output files. For a full scene, identify the hero asset(s) to finish and inspect before assembly. Do not allocate a new concept sheet merely because an existing part can be reused.
- Select methods by actual asset: mesh/curve/boolean/bevel/profile, sculpt/remesh/multires, Geometry Nodes, Grease Pencil, UV/PBR/decals/bake, simulation or lighting. Link the exact applicable installed skill or local course method, including version limits. Do not force every technique onto every asset.

Before a substantial sketch-to-model task, read [Sketch-to-method breakdown](references/sketch-to-method.md). Break the drawing into meaningful physical components, identify each component's material behavior and construction, then choose Blender methods per component. Do not model the whole image as one uniform mesh or choose a method from appearance alone. For example, treat soft cloth as a flexible panel with folds, hems, and real anchors; choose hand-shaped mesh for a static drape, and cloth simulation only when the requested gravity or motion requires it. Record the component-to-method map in the production contract before building.

## 2. Return a compact production contract
For each task: stable task ID, parent asset ID, objective, approved reference and camera, protected elements, assumptions, dependencies, component-to-method map, actual skill path, responsible role, allowed write paths, desired native file(s), observable pass criteria and required review views. The map names the component, physical behavior, material, construction/attachment, modeling method and check. Use the existing asset index and output paths; do not create a competing board. For an explicit local edit, plan only the changed part and affected checks. A full asset requires the actual .blend and any requested export, not merely a brief.

## 3. Dispatch and iterate
The Creative Partner leads and owns user communication. For complex work the available planner defines the contract; the builder creates geometry; lookdev owns material and light versions; the independent critic reviews actual clay/shaded views; the verifier checks the saved artifact and specific fixes. Do not claim delegation unless a native role actually executed. If unavailable, do a labeled sequential self-review. Parallelize independent assets only; one writer per file, versioned handoff, no simultaneous modifications to the same .blend.

Use the native-production skill for execution. A failed geometry or visual check returns to the builder; a material or lighting fault returns to lookdev. Check the fix in the same camera plus relevant side/back/detail views. Do not conflate a beautiful concept image, technical geometry check or high triangle count with accepted final art. Report actual blocked or untested work. Stop if real execution is unavailable; never fill the gap with a fake finished render. Keep evidence from successful repairs in the current project skill record.
