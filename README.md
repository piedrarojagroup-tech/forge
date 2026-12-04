<p align="center">
  <a href="https://github.com/piedrarojagroup-tech/forge/releases/tag/v0.1.0-preview.3">
    <img src="docs/forge-readme-cover.png" alt="FORGE — Game Development in Codex. Isometric level blockout." width="100%">
  </a>
</p>

<p align="center"><strong>An open-source game development partner for Codex.</strong></p>

<p align="center">
  <strong><a href="https://github.com/piedrarojagroup-tech/forge/archive/refs/heads/main.zip">Download latest source</a></strong>
  &nbsp;·&nbsp; <a href="https://piedrarojagroup-tech.github.io/forge/site/try/">Try the browser board</a>
  &nbsp;·&nbsp; <a href="README.zh-CN.md">简体中文</a>
</p>

Bring a concept sketch, a mechanic, or the project you already have. FORGE helps you decide what the player should do next, see which assets can serve that moment, and give yourself or your team one task with a clear way to check it.

## Start in Codex

1. Download and extract the [full FORGE source ZIP](https://github.com/piedrarojagroup-tech/forge/archive/refs/heads/main.zip). Have Node.js 24 and Git installed.
2. Open the extracted `FORGE` folder in the signed-in Codex desktop app.
3. Send **Start FORGE** and describe what you want to make or solve. Attach a sketch or name project files if useful. You do not need to choose a game type, agent, or software first; FORGE works out the relevant roles and asks only for a decision that changes the result.

```text
Start FORGE. I'm blocking out a side-scrolling level. Use my current sketch
and tiles to make the first jump readable. What should I change and test?
```

For that task, FORGE can trace what the player sees before takeoff, identify the existing tiles you can use to make the landing stand out, and write a handoff with a check from the actual gameplay camera.

## From idea to production

| Bring | Get back |
| --- | --- |
| A sketch or a gameplay idea | A player action, a camera or art direction choice, and the next small thing to test. |
| An asset folder or a work in progress | A reuse plan tied to the files and their intended placements. |
| A decision you're ready to build | A task with inputs, expected output, and an observable acceptance check. |

Stay in the same conversation as the work changes. When you need to lay out references or connect decisions to assets, use the optional Codex-Canvas side panel. The [browser board](https://piedrarojagroup-tech.github.io/forge/site/try/) lets you try the planning and export workflow in your browser.

## Preview status

| Available in this release | Verification |
| --- | --- |
| Project start, saved brief, resume, and specialist handoff | Verified from a fresh macOS extraction. All 137 automated checks passed. |
| Local production tools | Codex, Blender, and Godot were detected. A separate Godot project imported and ran a player interaction. |
| Codex desktop and editor integrations | Blender background production and official Lab MCP read/write, save/reopen and CPU rendering passed with a project-local bpy 5.3.0 runtime. Unity and Unreal packages still need verification in their respective editors. |

The complete preview is the ZIP attached to the [release](https://github.com/piedrarojagroup-tech/forge/releases/tag/v0.1.0-preview.3). See the [Quickstart](docs/QUICKSTART.md), [capability checklist](skills/forge-creative-partner/references/capabilities.md), and [feedback guide](docs/TESTING.md).

<details>
<summary>Install just the Creative Partner skill in an existing project</summary>

Send this to Codex, then invoke `$forge-creative-partner` with your task.

```text
$skill-installer install https://github.com/piedrarojagroup-tech/forge/tree/main/skills/forge-creative-partner
```

</details>

<details>
<summary>Develop and test FORGE</summary>

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
```

See the [source packaging guide](release/README.md) and the [demo workflow](skills/forge-creative-partner/references/demo-workflow.md).

</details>

## License

FORGE source, documentation, and original text workflow examples are available under the [MIT License](LICENSE). Bundled [Game Studios](.agents/skills/game-studios/references/source-notice.md) materials and the separately distributed Codex-Canvas plugin retain their respective licenses. External artwork and branding retain their respective rights.


## Native Blender production

Optional setup uses Python 3.12+ and uv. Run python3 integrations/blender/setup.py --check, then --apply to install the project-local official bpy 5.3.0 runtime, Blender Lab MCP and five production roles. See integrations/blender/setup.py --help.
