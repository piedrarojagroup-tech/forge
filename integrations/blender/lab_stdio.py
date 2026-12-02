"""Expose upstream Blender Lab tools with FORGE's runtime identity instructions."""

import importlib
from pathlib import Path
import pkgutil

import blmcp
import blmcp.tools
from mcp.server.fastmcp import FastMCP
import yaml


def main():
    prompt_file = Path(blmcp.__file__).parent / 'data/prompts.yml'
    instructions = yaml.safe_load(prompt_file.read_text(encoding='utf-8'))['initial_instructions']
    runtime = (
        'FORGE runtime identity: these tools connect to a separate, session-owned '
        'Blender 5.3 bpy background scene. They do not inspect or control the open '
        'Blender.app GUI scene. Begin by reading the actual file path. Open only '
        'the authorized project copy before editing. Save new 5.3 revisions '
        'separately from originals used by the installed Blender 5.2 application. '
        'Use CPU Cycles rendering in this environment. This MCP session owns '
        'its background process and stops it when the connection closes. '
    )
    server = FastMCP('forge-blender-lab-background', instructions=runtime + '\n\n' + str(instructions))
    for _, module_name, _ in pkgutil.iter_modules(blmcp.tools.__path__):
        if module_name.endswith('_toolcode') or module_name.startswith('_template_'):
            continue
        module = importlib.import_module('blmcp.tools.' + module_name)
        if hasattr(module, 'register'):
            module.register(server)
    server.run(transport='stdio')


if __name__ == '__main__':
    main()
