"""Run the official Blender Lab bridge in a dedicated local bpy process."""

import argparse
import json
import os
from pathlib import Path
import sys


def main():
    root = Path(__file__).resolve().parents[2]
    stack = root / '.local/forge-blender-stack'
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--blend', type=Path)
    parser.add_argument('--port', type=int, default=19876)
    args = parser.parse_args()
    if not 1024 <= args.port <= 65535:
        parser.error('Use a local unprivileged port from 1024 through 65535.')
    if args.blend is not None:
        args.blend = args.blend.resolve(strict=True)
        if not args.blend.is_relative_to(root):
            parser.error('The Blender source must be inside this FORGE workspace.')

    profile = stack / 'bpy-profile'
    for directory in ('config', 'scripts', 'datafiles', 'extensions'):
        target = profile / directory
        target.mkdir(parents=True, exist_ok=True)
        os.environ['BLENDER_USER_' + directory.upper()] = str(target)
    os.environ['BLENDER_USER_RESOURCES'] = str(profile)

    import bpy
    import addon_utils

    addon_parent = stack / 'blender-profile/scripts/addons'
    sys.path.insert(0, str(addon_parent))
    # This setting belongs to this disposable Python process. No preferences
    # are saved and no existing Blender application instance is contacted.
    bpy.context.preferences.system.use_online_access = True
    if not bpy.app.online_access:
        raise RuntimeError('Blender did not permit network access in this isolated process.')
    addon = addon_utils.enable('mcp', default_set=True, persistent=False)
    if addon is None:
        raise RuntimeError('The official Blender Lab add-on could not be enabled.')
    if args.blend is not None:
        bpy.ops.wm.open_mainfile(filepath=str(args.blend), load_ui=False, use_scripts=False)
    startup = {
        'blender_version': bpy.app.version_string,
        'background': bpy.app.background,
        'online_access': bpy.app.online_access,
        'file': bpy.data.filepath,
        'addon': addon.__file__,
        'transport': 'official Blender Lab TCP bridge',
        'host': '127.0.0.1',
        'port': args.port,
        'profile': str(profile),
    }
    (stack / 'reports/bpy-mcp-startup.json').write_text(json.dumps(startup, indent=2), encoding='utf-8')
    print('FORGE_BPY_MCP', json.dumps(startup), flush=True)
    # The upstream CLI handler performs the same online-access check as the
    # Blender application, then runs its blocking background request loop.
    return addon._cli_execute_handler(['--host', '127.0.0.1', '--port', str(args.port)])


if __name__ == '__main__':
    raise SystemExit(main())
