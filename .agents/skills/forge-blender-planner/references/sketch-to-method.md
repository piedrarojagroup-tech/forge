# Sketch-to-method breakdown

Use this before modeling any user sketch or reference. The purpose is to understand what the pictured thing is physically made from, how its pieces connect or move, and which Blender construction method fits each piece. Do not choose one modeling method for the whole image.

## Read the drawing before choosing tools

Record:

- **Observed design:** silhouette, visible construction lines, overlaps, folds, seams, fasteners, pivots, and the user's named materials.
- **Object purpose:** what the asset is, how it is worn, held, supported, opened, or used.
- **Protected choices:** pose, camera, silhouette, proportions, and details the creator wants preserved.
- **Unknowns:** unseen sides, thickness, attachment points, dimensions, and material behavior. Mark each as inferred; do not present a guess as a confirmed design.

Split the drawing into meaningful physical components, not arbitrary colored regions. For each component, fill this table in the task brief or production notes:

| Component | Evidence and purpose | Material and behavior | Construction and connections | Blender method | Check |
|---|---|---|---|---|---|

Use one row per part when it has its own material, shape logic, motion, attachment, or acceptance check. A single mesh can contain multiple material zones when their construction is continuous; separate objects when a piece needs independent shaping, motion, reuse, or inspection.

## Route methods by physical behavior

| What the sketch shows | Model it as | Suitable methods and checks |
|---|---|---|
| Silk, satin, or other soft hanging cloth | A thin flexible panel with tension between real attachment points | Build a surface mesh from the panel outline or pattern. Shape the major drape and folds by hand for a static art-directed asset. Use cloth simulation with pins and collision only when gravity-driven drape or motion is needed; correct and freeze a production shape only after the result is approved. Add real edge thickness with Solidify where appropriate; model hems, seams, piping, and fasteners as distinct geometry. Check attachment, fold direction, thickness, and front/back silhouette. A material shader alone cannot make a flat sheet read as cloth. |
| Tailored garment, sleeve, or layered robe | Overlapping panels that follow a body and may deform at joints | Separate garment panels by construction and overlap order. Shape seam lines, cuffs, collars, and closures as real forms. Use cloth simulation only for the parts that need drape; use weights or deformation tests for animated parts. Check body clearance, layer order, pose intersections, and silhouette. |
| Cushion, quilt, or padded upholstery | A compressible volume enclosed by fabric | Build the supported volume first, then shape the cover, seams, piping, and compression folds. Use sculpting or controlled mesh shaping for static forms; use cloth simulation only when the sag/compression is part of the requested behavior. Check contact with the seat/body and avoid a flat sheet or hard-shell look. |
| Leather belt, strap, or webbing | A curved strip with width, thickness, bends, and tension | Use a profile or mesh strip with Solidify/bevel as needed; make buckles, holes, and anchor hardware separate rigid parts. Check that the strap follows its support, passes through the correct loops, and does not float. |
| Rope, cord, tassel, or cable | A path with a specific cross-section and endpoints | Use a Bezier/poly curve with a bevel profile for smooth cords; build twisted strands as mesh only when they are close enough to need that detail. Attach both ends to visible hardware or a believable knot. Check bend radius, sag, contact, and scale. |
| Metal armor, brackets, or mechanisms | Rigid shells, plates, and parts with actual thickness and joints | Build profiles, shells, or meshes with bevels and weighted normals. Use Booleans only for intentional openings and inspect the resulting topology. Split pieces at real joints and fasteners. Check thickness, overlap, clearance, and movement. |
| Wood furniture, frames, or handles | Load-bearing pieces with grain direction and joinery | Build each beam, panel, rail, or turned part as a real form. Show how the pieces meet; do not use a texture to imply missing structure. Check support, contact, thickness, and assembly order. |
| Organic body, creature, or soft sculpted form | Continuous volumes shaped by anatomy or growth | Use a planned mesh or sculpt/remesh/multires workflow for the primary form; keep eyes, teeth, claws, armor, and other material changes distinct. Check silhouette and volume from multiple views before surface detail. |
| Hair, fur, or grass | Strands or clumps suited to camera distance and target use | Use groomed curves for close hero strands or cards/instancing for game-distance coverage. Check roots, flow direction, silhouette, overdraw, and export needs. |
| Repeated trim, scales, tiles, or set dressing | One approved master repeated with controlled spacing | Use arrays, Geometry Nodes, or linked instances after the master shape and spacing are approved. Check intersections, direction, variation, and editability. |

These are routing choices, not mandatory effects. A still cloth prop usually needs controlled mesh shaping more than a simulation; simulation is not a substitute for reading folds, tension, and attachment from the drawing. Select only the methods required by the asset and its intended use.

## Build in dependency order

1. Establish the overall silhouette, scale anchors, and camera match.
2. Build supports, body volumes, and load-bearing structures.
3. Add attached or overlapping layers in their real order, including cloth panels and straps.
4. Add moving parts, seams, hems, hardware, and secondary details.
5. Add shaders, fine texture, and presentation lighting after form and material roles read in clay.

For each iteration, change the named component that failed and recheck its contact with neighboring parts. Do not add ornament to hide a structural mismatch.

## Required handoff

Before substantial modeling, provide a concise decomposition and method map with:

- named components and what each does;
- observed material and physical behavior (rigid, flexible, padded, organic, articulated, or simulated);
- attachment, overlap, support, and movement relationships;
- chosen method for each component and why it fits;
- details inferred from missing views;
- a visible check for silhouette, construction, material separation, and any movement.

The map is the modeling plan. It does not require a separate approval when the user has already authorized the model and the unresolved details can be inferred safely.
