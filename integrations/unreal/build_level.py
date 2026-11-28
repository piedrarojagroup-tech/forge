"""Run inside UE5 Editor with the FORGE plugin compiled; FORGE_LAYOUT supplies the layout."""
import json
import os
from pathlib import Path
from uuid import uuid4
import unreal as ue


def build():
    source = Path(os.environ.get("FORGE_LAYOUT", str(Path(__file__).with_name("layout.json"))))
    scene = json.loads(source.read_text(encoding="utf-8"))
    if scene.get("version") != 1 or not scene.get("groups") or not scene.get("stops"):
        raise ValueError("Invalid playable layout")
    if ue.EditorLoadingAndSavingUtils.get_dirty_map_packages():
        raise RuntimeError("Save the current map before creating the FORGE level.")
    levels = ue.get_editor_subsystem(ue.LevelEditorSubsystem)
    actors = ue.get_editor_subsystem(ue.EditorActorSubsystem)
    world_editor = ue.get_editor_subsystem(ue.UnrealEditorSubsystem)
    folder = "/Game/ForgePlayable/Run_" + uuid4().hex[:10]
    asset_tools = ue.AssetToolsHelpers.get_asset_tools()
    mat = asset_tools.create_asset("SceneColors", folder, ue.Material, ue.MaterialFactoryNew())
    colors = ue.MaterialEditingLibrary.create_material_expression(mat, ue.MaterialExpressionVertexColor)
    if not ue.MaterialEditingLibrary.connect_material_property(colors, "", ue.MaterialProperty.MP_BASE_COLOR):
        raise RuntimeError("Could not connect the scene vertex colors")
    mat.set_editor_property("two_sided", True)
    ue.MaterialEditingLibrary.recompile_material(mat)
    if not ue.EditorAssetLibrary.save_loaded_asset(mat):
        raise RuntimeError("Could not save the vertex color material")
    if not levels.new_level(folder + "/Investigation"):
        raise RuntimeError("Could not create the level")
    def spawn(cls, location, label):
        actor = actors.spawn_actor_from_class(cls, location)
        if not actor:
            raise RuntimeError("Could not spawn " + label)
        actor.set_actor_label(label)
        return actor
    def convert(values, scale):
        return [ue.Vector(values[i+1]*scale, values[i]*scale, values[i+2]*scale)
                for i in range(0, len(values), 3)]
    for section in scene["groups"]:
        points = convert(section["vertices"], 100)
        pivot = (ue.Vector(section["originY"]*100, section["originX"]*100, section["originZ"]*100)
                 if section.get("master") else points[0])
        mesh = spawn(ue.ForgeMesh, pivot, section["name"] + "." + str(section["slot"]))
        if section.get("master"):
            mesh.set_folder_path("FORGE/" + section["master"] + "/" + section["name"])
        mesh.set_editor_property("source_name",section["name"])
        mesh.set_editor_property("points", [value - pivot for value in points])
        mesh.set_editor_property("indices", section["indices"])
        mesh.set_editor_property("normals", convert(section["normals"], 1))
        mesh.set_editor_property("tint", ue.LinearColor(**scene["colors"][section["color"]]))
        mesh.set_editor_property("surface_material", mat)
        mesh.rebuild()
    for i, stop in enumerate(scene["stops"]):
        actor = spawn(ue.ForgeStop, ue.Vector(stop["y"]*100, stop["x"]*100, 0), stop["id"])
        if stop.get("occluder"):
            actor.set_editor_property("eye_height",stop["eyeHeight"]*100)
            actor.set_editor_property("occluder",stop["occluder"])
            actor.set_editor_property("target",ue.Vector(stop["targetY"]*100, stop["targetX"]*100, stop["targetZ"]*100))
        actor.set_editor_property("sequence", i)
        actor.set_editor_property("prompt", stop["title"])
        actor.set_editor_property("finding", stop["text"])
    start = scene["stops"][0]
    spawn(ue.PlayerStart, ue.Vector(start["y"]*100-80,start["x"]*100,95), "Investigator Start")
    sun = spawn(ue.DirectionalLight, ue.Vector(0,0,600), "Sun")
    sun.get_component_by_class(ue.DirectionalLightComponent).set_mobility(ue.ComponentMobility.MOVABLE)
    sun.set_actor_rotation(ue.Rotator(pitch=-55,yaw=30,roll=0), False)
    settings = world_editor.get_editor_world().get_world_settings()
    settings.set_editor_property("default_game_mode", ue.ForgeGameMode.static_class())
    if not levels.save_current_level():
        raise RuntimeError("Could not save the playable map")
    ue.log("FORGE playable map saved: " + folder + "/Investigation")


if __name__ == "__main__":
    build()
