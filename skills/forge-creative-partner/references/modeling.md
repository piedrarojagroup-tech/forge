# Editable Blender modeling

<!-- FORGE-NATIVE-BLENDER-v1 BEGIN -->
For native Blender production use `.agents/skills/forge-blender-native-production/SKILL.md` and the skills resolved by the existing task brief. Use a real Blender instance/headless bpy, never substitute an image or raw independent Python primitive scene for a finished Blender asset. Use official Blender Lab MCP when connected and safe. For full high-fidelity models, review actual clay and shaded views, inspect geometry, perform targeted revisions and check the saved .blend. Use `forge-blender-planner` first for substantial work; delegate to the actual available planner, builder, lookdev, critic and verifier roles when useful. Preserve original source/design and existing board. No Meshy, Tripo, external generative 3D calls or new billed APIs. Do not treat an installed skill as verified production capability. Report blocked stages accurately.
<!-- FORGE-NATIVE-BLENDER-v1 END -->


Use `node apps/cli/forge.mjs task-brief <thread> model` on the current board. Its `modeling` entries expose the installed guide and runnable script for each phase. In chat without a board, use the same project-local guides and the creator's supplied files. Inspect the approved drawing and existing assets before selecting what to model.

Before writing geometry, read `.agents/skills/forge-blender-planner/references/sketch-to-method.md` and give the drawing a component-by-component breakdown. State what each piece is, what it does, its material and physical behavior, how it attaches or overlaps, what is visible versus inferred, which Blender method fits it, and how that piece will be checked. Use different construction methods for different materials and behaviors in the same design. For soft cloth, model a flexible panel with designed folds, hems/seams, thickness and attachment points; hand-shape static cloth, and use pinned simulation only when drape or motion calls for it. Do not proceed from a material name directly to a shader or use one geometry technique for the whole sketch.

1. **Reference and graybox.** Load `.agents/skills/blender-image-to-3d/SKILL.md`. Confirm the scale anchors and visible parts from the supplied reference. Mark the inferred sides, thickness and connections. Use `review_render.py` to render a graybox from the reference direction plus front, side, top, back and three-quarter views. Compare the silhouette and important joins before adding material or ornament. Use `world_gate.py` for a calibrated orthographic matte with a known scene registration. A fitted reference direction is a review aid until the reference projection has been checked.
2. **Build the approved form.** For hard-surface parts, load `.agents/skills/blender-hardsurface-modeling/SKILL.md` and its `blender-core` companion. Select the modifier stack per part. Use `apply_stack.py` for an appropriate bevel or subdivision pass and save a new editable version. For organic forms, choose mesh or sculpt techniques based on deformation and silhouette. For environment kits, preserve shared masters, pivots, grid and connections. Keep fine details editable and inspect shading at the intended viewing distance.
3. **Verify the saved revision.** Load `.agents/skills/blender-asset-qa/SKILL.md` and run FORGE's read-only review on the affected objects. Inspect the tool's mesh findings and the rendered clay and wire shots. If a shape or join fails, revise it and recheck. Use `blockout` to review graybox geometry before assigning materials or laying out UVs, `render` for presentation models, and `game` for game-oriented mesh, material, and UV checks. Engine import and a gameplay-camera check are separate evidence.

```sh
node apps/cli/forge.mjs model-review path/to/Asset-v02.blend outputs/Asset/review-v02 \
  --object Housing --object Handle --profile render
```

The review writes `review.json`, five clay views and a five-view wireframe sheet. Use `--ref-camera=azimuth,elevation,lens` to add a clay view from a known reference direction (lens `0` gives orthographic framing). Curves remain visible in the clay images and are listed separately from meshes in the report. Exit code 2 means the review ran and found geometry issues. `ready-for-visual-review` still requires examination of the shots. Keep the previous revision and register the approved model, review files and remaining gaps under the original asset ID.

If the Mac's restricted shell cannot initialize Metal during Blender startup, run the review from the Blender desktop session and verify the resulting files. Keep the open scene untouched by using a separate Blender process and a saved version.

For direct replacement of known parts, use the existing base-mesh size and pivot check:
```sh
blender --background --disable-autoexec scene.blend --python-exit-code 1 --python integrations/blender/check_assets.py -- --objects ColumnBase ColumnVariant --replacement ColumnBase ColumnVariant
```
Omit `--replacement` when dimensions are meant to differ. Inspect final evaluated silhouettes and actual placement separately.

Methods: [Blender Image to 3D](https://github.com/majidmanzarpour/blender-game-skills/tree/f0ef29385a03de139957e6f700b801cdc00b7e29/skills/blender-image-to-3d) and [Hard Surface, Asset QA and Blender Core](https://github.com/EL4CTEO/blender-skills/tree/ab601e27a247c18773924188eb580f81c561b249/skills). The bundled sources retain their MIT licenses.
