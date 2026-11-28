extends SceneTree

func load_asset(path):
    var doc = GLTFDocument.new()
    var state = GLTFState.new()
    assert(doc.append_from_file(path, state)==OK, path)
    return doc.generate_scene(state)

func parts(node):
    return node.find_children("*", "MeshInstance3D", true, false)

func record(root):
    var report = {}
    for p in parts(root):
        var mat = p.mesh.surface_get_material(0)
        var bounds = p.transform * p.mesh.get_aabb()
        report[str(p.name)]={"mat":str(mat.resource_name), "lo":str(bounds.position), "hi":str(bounds.end), "faces":p.mesh.get_faces().size()/3}
    return report

func check_main():
    var path=OS.get_cmdline_user_args()[0]
    var timber = load_asset(path+"/TimberBay.glb")
    var iron = load_asset(path+"/IronBraceBay.glb")
    var wood_record = record(timber)
    var iron_record = record(iron)
    assert(len(wood_record)==5 and len(iron_record)==5)
    for key in wood_record:
        assert(wood_record[key].faces==12 and wood_record[key].lo==iron_record[key].lo and wood_record[key].hi==iron_record[key].hi)
        if key.begins_with("Brace"):
            assert(wood_record[key].mat=="Timber" and iron_record[key].mat=="Iron")
        else:
            assert(wood_record[key]==iron_record[key])
    for name in ["Post","Lintel","TimberBrace","IronBrace"]:
        var master=load_asset(path+"/"+name+".glb")
        assert(len(parts(master))==1)
        master.free()
    for mesh in parts(timber):
        if str(mesh.name).begins_with("Brace"):
            for alt in parts(iron):
                if alt.name==mesh.name: mesh.mesh=alt.mesh
    assert(record(timber)==iron_record)
    var gltf=GLTFDocument.new();var state=GLTFState.new()
    assert(gltf.append_from_scene(timber,state)==OK)
    assert(gltf.write_to_filesystem(state,path+"/Roundtrip_Swap.glb")==OK)
    var restored=load_asset(path+"/Roundtrip_Swap.glb")
    var original=load_asset(path+"/TimberBay.glb")
    assert(record(restored)==iron_record and record(original)==wood_record)
    print("FORGE_ROUNDTRIP_OK: 2 assemblies, 4 masters, 2 per-instance swaps; independently reopened both variants.")
    print("FORGE_DIMENSIONS: ", wood_record)
    for mesh in [restored,original,iron,timber]: mesh.free()
    quit(0)

func _init():
    call_deferred("check_main")
