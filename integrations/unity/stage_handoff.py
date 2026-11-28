"""Build versioned, self-contained editor handoffs without touching a user's project."""
import argparse
import json
from mesh_layout import check_layout, convert
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
UNREAL = HERE.parent / "unreal"

def main():
    p = argparse.ArgumentParser(description=__doc__)
    source = p.add_mutually_exclusive_group(required=True)
    source.add_argument("--blend", type=Path)
    source.add_argument("--geometry", type=Path, help="neutral indexed library and placements")
    p.add_argument("--stops", type=Path, default=HERE / "stops.json")
    p.add_argument("--output", type=Path, required=True, help="new folder")
    p.add_argument("--engine", choices=("unity","unreal","both"), default="both")
    p.add_argument("--blender", default=os.environ.get("BLENDER_BIN") or shutil.which("blender") or "/Applications/Blender.app/Contents/MacOS/Blender")
    args = p.parse_args()
    dest = args.output.resolve()
    if dest.exists():
        p.error("Output directory already exists; use a new path.")
    if not (args.blend or args.geometry).is_file() or not args.stops.is_file():
        p.error("Blend or stops file does not exist.")
    dest.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=dest.parent) as tmp:
        work = Path(tmp)
        shared = work / "layout.json"
        if args.geometry:
            convert(args.geometry, args.stops, shared)
        else:
            subprocess.run([args.blender, "--background", str(args.blend.resolve()), "--python-exit-code","1",
                        "--python", str(HERE/"export_scene.py"), "--", "--stops",str(args.stops.resolve()),
                        "--output",str(shared)],check=True)
        report = check_layout(shared)
        bundle = work / "handoff"
        if args.engine in ("unity","both"):
            unity = bundle / "Unity/Assets/ForgeDemo"
            shutil.copytree(HERE/"ForgeDemo",unity)
            shutil.copy(shared,unity/"Editor/layout.json")
        if args.engine in ("unreal","both"):
            ue = bundle / "Unreal"
            shutil.copytree(UNREAL/"ForgeDemo",ue/"Plugins/ForgeDemo")
            python_dir = ue/"Content/Python/FORGE"
            python_dir.mkdir(parents=True)
            shutil.copy(shared,python_dir/"layout.json")
            shutil.copy(UNREAL/"build_level.py",python_dir)
        shutil.copy(HERE/"ENGINE_HANDOFF.md",bundle)
        (bundle/"handoff-report.json").write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n")
        bundle.rename(dest)
    print("FORGE handoff:",dest)

if __name__ == "__main__":
    main()
