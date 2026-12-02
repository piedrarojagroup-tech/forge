"""Run a script or expression with FORGE's separate official bpy environment."""

import argparse
from pathlib import Path
import subprocess
import sys

PROJECT = Path(__file__).resolve().parents[2]
PYTHON = PROJECT / ".local" / "forge-blender-stack" / "bpy-env" / "bin" / "python"

BOOTSTRAP = """
import json
import pathlib
import runpy
import sys
import bpy

settings = json.loads(sys.argv[1])
# A background job does not need user-folder file-browser thumbnails.
# This preference is process-local and is never saved to the user's profile.
bpy.context.preferences.filepaths.file_preview_type = "NONE"
print("FORGE bpy runtime " + bpy.app.version_string, file=sys.stderr, flush=True)
if settings["blend"]:
    bpy.ops.wm.open_mainfile(filepath=settings["blend"], use_scripts=False, load_ui=False)
if settings["script"]:
    sys.argv = [settings["script"], *settings["arguments"]]
    runpy.run_path(settings["script"], run_name="__main__")
else:
    sys.argv = ["forge-bpy-expression", *settings["arguments"]]
    exec(compile(settings["expression"], "<forge-bpy-expression>", "exec"), {"__name__": "__main__"})
"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--blend", type=Path)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--script", type=Path)
    source.add_argument("--expr")
    parser.add_argument("--timeout", type=float, default=180)
    parser.add_argument("arguments", nargs=argparse.REMAINDER)
    args = parser.parse_args()
    if args.timeout <= 0:
        parser.error("--timeout must be positive")
    if not PYTHON.is_file():
        parser.error("The project-local bpy runtime is missing")
    for label, path in [("--blend", args.blend), ("--script", args.script)]:
        if path is not None and not path.is_file():
            parser.error(label + " file does not exist")
    import json

    settings = {
        "blend": str(args.blend.resolve()) if args.blend else None,
        "script": str(args.script.resolve()) if args.script else None,
        "expression": args.expr,
        "arguments": args.arguments,
    }
    try:
        result = subprocess.run(
            [str(PYTHON), "-X", "faulthandler", "-c", BOOTSTRAP, json.dumps(settings)],
            cwd=Path.cwd(),
            timeout=args.timeout,
        )
        return result.returncode if result.returncode >= 0 else 128 - result.returncode
    except subprocess.TimeoutExpired:
        print("FORGE bpy execution timed out", file=sys.stderr)
        return 124


if __name__ == "__main__":
    raise SystemExit(main())
