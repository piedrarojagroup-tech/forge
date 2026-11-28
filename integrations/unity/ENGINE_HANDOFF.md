# Unity and Unreal Engine 5 handoff

Generate an engine package from the bundled static scene or a compatible Blender file. The package carries geometry, normals, placements, base material colors, and the sample investigation route. Keep the original scene for complex materials, textures, rigs, and animation.

From the repository root, choose a new output directory:

```sh
python3 integrations/unity/stage_handoff.py --geometry examples/changan-art/geometry.json --output ./forge-engine-sample
```

Use `--engine unity` or `--engine unreal` to generate one package. When Blender is installed and available to the command, you can use `--blend path/to/scene.blend` in place of `--geometry`. The preparation checks triangles, materials, and the sample sightline. See `handoff-report.json` for its results.

## Unity

The adapter targets Unity 2022.3 and Unity 6. Copy the generated `Unity/Assets/ForgeDemo` folder into your project’s `Assets` folder. Wait for scripts to compile, select **FORGE → Open bundled demo**, and enter Play mode in the generated `Investigation` scene.

## Unreal Engine 5

The adapter targets UE 5.3 or later with a C++ toolchain. Close the editor and copy `Unreal/Plugins/ForgeDemo` and `Unreal/Content/Python/FORGE` into the matching folders of your project. Compile the Development Editor target. Open the editor, enable **FORGE Playable Layout** and **Python Editor Script Plugin**, and save your current map. Use **Tools → Execute Python Script** to run `Content/Python/FORGE/build_level.py`. Open the generated map under `/Game/ForgePlayable/Run_…/Investigation` and press Play from the default Player Start. Add that map to your packaging settings if needed.

## Verify in the editor

Use WASD to move, the left and right arrow keys to turn, and E to interact within two metres of the active target. Check the manifest, find the strap, talk to the driver, verify the sightline, and report back. In your target editor, confirm compile status, scale, appearance, collision, and the complete route. Record those checks separately from package generation.

To use your own route, pass `--stops` with a JSON file shaped like `stops.json`. Give each stop a unique ID, title, text, and planar `x` and `y` coordinates in metres. The Blender convention is +Y forward and +Z up. Make sure the ground is walkable and check the route and sightlines with your actual game camera.
