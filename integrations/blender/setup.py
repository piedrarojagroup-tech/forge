#!/usr/bin/env python3
"""Set up FORGE's project-local Blender runtime without launching an editor."""

import argparse
import datetime
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import tomllib

LAB_URL = 'https://projects.blender.org/lab/blender_mcp.git'
LAB_REVISION = '2cea8d566dde07fbac28a61d698909d69724e853'
BPY_VERSION = '5.3.0'
ROLES = ('planner', 'builder', 'lookdev', 'critic', 'verifier')


def run(arguments, **kwargs):
    return subprocess.run([str(item) for item in arguments], check=True,
                          text=True, timeout=600, **kwargs)


def python_in(directory):
    return directory / ('Scripts/python.exe' if os.name == 'nt' else 'bin/python')


def package_version(python, name):
    if not python.is_file():
        return None
    code = ('import importlib.metadata as m; '
            f'print(m.version({name!r}))')
    result = subprocess.run([str(python), '-c', code], text=True,
                            capture_output=True, timeout=20)
    return result.stdout.strip() if result.returncode == 0 else None


def ensure_environment(directory, requirement, package, version, uv, cache):
    python = python_in(directory)
    installed = package_version(python, package)
    if installed == version:
        return
    if installed is not None:
        raise RuntimeError(f'Preserved existing {package} {installed}; expected {version}.')
    if not python.is_file():
        run([sys.executable, '-m', 'venv', directory])
    if uv:
        run([uv, 'pip', 'install', '--python', python, requirement],
            env={**os.environ, 'UV_CACHE_DIR': str(cache)})
    else:
        run([python, '-m', 'pip', 'install', '--cache-dir', cache, requirement])
    if package_version(python, package) != version:
        raise RuntimeError(f'{package} installation did not pass its version check.')


def configure(root):
    """Append missing entries. Existing user entries are never replaced."""
    file = root / '.codex/config.toml'
    before = file.read_text(encoding='utf-8') if file.exists() else ''
    config = tomllib.loads(before)
    extra = []
    if 'forge_blender_lab' not in config.get('mcp_servers', {}):
        # Resolve this machine's paths at installation, not in published source.
        extra.append('\n'.join([
            '[mcp_servers.forge_blender_lab]',
            'command = ' + json.dumps(sys.executable),
            'args = ' + json.dumps([str(root / 'integrations/blender/lab_managed_mcp.py')]),
            'startup_timeout_sec = 30', 'tool_timeout_sec = 120',
            '[mcp_servers.forge_blender_lab.env]',
            'PYTHONDONTWRITEBYTECODE = "1"',
        ]))
    for role in ROLES:
        name = 'forge_blender_' + role
        relative = 'agents/forge-blender-' + role + '.toml'
        if not (root / '.codex' / relative).is_file():
            raise RuntimeError(f'Missing role file {relative}; use the complete FORGE source download.')
        existing = config.get('agents', {}).get(name)
        if existing is not None:
            if existing.get('config_file') != relative:
                raise RuntimeError(f'Preserved conflicting agent configuration {name}.')
            continue
        extra.append(f'[agents.{name}]\nconfig_file = {json.dumps(relative)}')
    if not extra:
        return False
    updated = before.rstrip() + '\n\n# FORGE project-local Blender setup\n' + '\n\n'.join(extra) + '\n'
    tomllib.loads(updated)
    file.parent.mkdir(parents=True, exist_ok=True)
    if file.exists():
        backups = root / '.local/forge-blender-stack/backups/setup'
        backups.mkdir(parents=True, exist_ok=True)
        timestamp = datetime.datetime.now().strftime('%Y%m%d-%H%M%S-%f')
        shutil.copy2(file, backups / (timestamp + '-config.toml'))
    with tempfile.NamedTemporaryFile(mode='w', encoding='utf-8', dir=file.parent, delete=False) as temporary:
        temporary.write(updated)
        temp = Path(temporary.name)
    temp.chmod(file.stat().st_mode & 0o777 if file.exists() else 0o600)
    temp.replace(file)
    return True


def inventory(root):
    stack = root / '.local/forge-blender-stack'
    file = root / '.codex/config.toml'
    config = tomllib.loads(file.read_text(encoding='utf-8')) if file.exists() else {}
    addon = stack / 'blender-profile/scripts/addons/mcp/blender_manifest.toml'
    manifest = tomllib.loads(addon.read_text()) if addon.is_file() else {}
    return {
        'bpy_version': package_version(python_in(stack / 'bpy-env'), 'bpy'),
        'lab_version': package_version(python_in(stack / 'upstream/blender-lab-mcp/mcp/.venv'), 'blender-mcp'),
        'addon_version': manifest.get('version'),
        'mcp_configured': 'forge_blender_lab' in config.get('mcp_servers', {}),
        'roles_registered': [role for role in ROLES if 'forge_blender_' + role in config.get('agents', {})],
        'runtime_connection': 'not-tested-by-setup',
    }


def apply(root):
    stack = root / '.local/forge-blender-stack'
    source = stack / 'upstream/blender-lab-mcp'
    stack.mkdir(parents=True, exist_ok=True)
    uv = shutil.which('uv')
    if not source.exists():
        run(['git', 'clone', '--branch', 'v1.0.3', '--single-branch', LAB_URL, source])
    revision = run(['git', '-C', source, 'rev-parse', 'HEAD'], capture_output=True).stdout.strip()
    if revision != LAB_REVISION:
        raise RuntimeError('Existing Blender Lab checkout differs from pinned v1.0.3; preserved.')
    ensure_environment(stack / 'bpy-env', 'bpy==' + BPY_VERSION, 'bpy', BPY_VERSION,
                       uv, stack / 'bpy-cache')
    ensure_environment(source / 'mcp/.venv', str(source / 'mcp'), 'blender-mcp', '1.0.3',
                       uv, stack / 'uv-cache')
    addon = stack / 'blender-profile/scripts/addons/mcp'
    if addon.exists():
        manifest = tomllib.loads((addon / 'blender_manifest.toml').read_text())
        if manifest.get('version') != '1.0.3':
            raise RuntimeError('Existing isolated Blender add-on differs from 1.0.3; preserved.')
    else:
        addon.parent.mkdir(parents=True, exist_ok=True)
        shutil.copytree(source / 'addon/blender_mcp_addon', addon,
                        ignore=shutil.ignore_patterns('__pycache__', '*.pyc'))
    for name in ('config', 'scripts', 'datafiles', 'extensions'):
        (stack / 'bpy-profile' / name).mkdir(parents=True, exist_ok=True)
    (stack / 'reports').mkdir(exist_ok=True)
    configure(root)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', type=Path, default=Path(__file__).resolve().parents[2])
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument('--check', action='store_true')
    mode.add_argument('--apply', action='store_true')
    mode.add_argument('--configure-only', action='store_true', help='Write project config only; no downloads or runtime claim')
    args = parser.parse_args()
    root = args.root.resolve()
    if not (root / 'AGENTS.md').is_file() or not (root / 'integrations/blender/lab_managed_mcp.py').is_file():
        parser.error('Choose an existing complete FORGE source folder.')
    if args.apply:
        if sys.version_info[:2] != (3, 12):
            parser.error('Use an existing Python 3.12 interpreter for the pinned bpy 5.3 runtime.')
        apply(root)
    elif args.configure_only:
        configure(root)
    print(json.dumps(inventory(root), ensure_ascii=False, indent=2))


if __name__ == '__main__':
    try:
        main()
    except (OSError, ValueError, RuntimeError, subprocess.SubprocessError) as error:
        print('FORGE Blender setup: ' + str(error), file=sys.stderr)
        raise SystemExit(1)
