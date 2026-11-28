# Editable Blender modeling

1. Use the approved drawing and a known dimension. Set units, pivots, parts and a matching review camera. Mark unseen dimensions or backs as assumptions. Block primary shapes first. Compare silhouette and proportions from the reference view and gameplay camera before detailing.
2. Choose the smallest appropriate route. For mechanical props, keep editable parts and useful modifiers. For environment kits, share the master, grid and connection points. For organic forms, check geometry and deformation needs before choosing mesh or sculpt detail. Use existing project masters wherever suitable.
3. With the detected Blender executable and approved write scope, build through bpy or an available editor integration. Reopen the blend, inspect unwelded or intersecting parts and verify one representative variant or swap where relevant. Export only as needed, and check a clean reimport. Record output files, actual checks and inferred geometry with the originating asset ID.

When using the FORGE project, run its read-only geometry check on the saved file:
```sh
blender --background --disable-autoexec scene.blend --python-exit-code 1 --python integrations/blender/check_assets.py -- --objects ColumnBase ColumnVariant --replacement ColumnBase ColumnVariant
```
Omit `--replacement` when dimensions are meant to differ. This check reads base mesh geometry, dimensions and pivot offsets. Inspect the final evaluated silhouette and actual placement separately.

Methods: [Blender Image to 3D](https://github.com/majidmanzarpour/blender-game-skills/blob/main/skills/blender-image-to-3d/SKILL.md), [Hard Surface](https://github.com/EL4CTEO/blender-skills/blob/main/skills/blender-hardsurface-modeling/SKILL.md), [Asset QA](https://github.com/EL4CTEO/blender-skills/blob/main/skills/blender-asset-qa/SKILL.md).
