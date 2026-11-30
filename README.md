# FORGE

**[下载 FORGE v0.1.0-preview.3 / Download the Codex Agent](https://github.com/piedrarojagroup-tech/forge/releases/tag/v0.1.0-preview.3)**  
解压发行页的 ZIP，在 Codex 打开 `FORGE` 文件夹，然后发送 **启动 FORGE**。

在 Codex 打开这个文件夹，输入 **启动 FORGE**，再说你想解决什么。已有项目会从原画布、已定设计和资产编号继续。第一次打开解压后的新副本时，FORGE 会检查并补齐这个文件夹里的专业角色配置。

FORGE helps game artists, designers, and small teams turn ideas and existing artwork into a clear plan for what to make next. Start with a sketch, a mechanic, a few references, or assets you already have. Talk through the choices in Codex and keep the decisions, revisions, and deliverables together on one editable canvas.

[FORGE 功能清单](skills/forge-creative-partner/references/capabilities.md) · [Try a blank project board](https://piedrarojagroup-tech.github.io/forge/site/try/) · [Quickstart](docs/QUICKSTART.md) · [Preview test and feedback](docs/TESTING.md)

## Use the combined FORGE Agent

Open the FORGE project folder in Codex and say **启动 FORGE** or **Start FORGE**, followed by what you need. For example, “启动 FORGE，给当前选中的道具写一份美术规格，再找另一位审阅者核对。” FORGE reads the current brief and assets, selects the Game Studios workflow and returns the result in the same conversation. The partner handles asset specifications, approved design changes, production handoffs and independent reviews.

On first activation in an extracted copy, FORGE checks the local specialist setup and initializes missing role files in that project. Codex can discover newly written role files in a fresh project session.

## Install the FORGE Skill in Codex

Paste this into Codex and approve the download if prompted.

```text
$skill-installer install https://github.com/piedrarojagroup-tech/forge/tree/main/skills/forge-creative-partner
```

In your project, say **$forge-creative-partner** and describe what you want help with. The Skill works in your existing Codex conversation and project. The FORGE workspace and optional native canvas use the separate local preview setup below.

## How it works

1. **Bring what you have.** Share a drawing, a gameplay idea, a design question, or an asset folder. Tell FORGE what you want to make or decide.
2. **Choose a direction.** Compare options one decision at a time. For a game, agree on what the player does and what the camera needs to show.
3. **Build your canvas.** Organize references, player routes, and decisions on one board. Move cards, annotate images, or revisit a choice. Compare revisions and review the specific work affected by a change.
4. **Hand off the work.** See what can be reused and what needs creating. Make a brief for each teammate with the exact task, quantity, references, expected files, and a check for what counts as done.
5. **Test and pick up later.** Attach your test result and deliverables to the decision. Keep the earlier version when you revise the work, then reopen the same conversation to continue.

## From a brief to a Demo

Choose what the Demo should prove before budgeting art. FORGE can prepare a spatial preview with the player route and interactions, then derive the reference, asset and engine work from that draft. See the [Demo workflow](skills/forge-creative-partner/references/demo-workflow.md).

## Start in Codex

1. Download and extract the source, or clone the repository. Install **Node.js 24** and **Git**. Sign in to the **Codex desktop app**.
2. Open the extracted or cloned folder as a Codex project. For an editable side-panel canvas, enable **Codex-Canvas** if you have access to it. The plugin is supplied separately. Project chat and file-based handoffs are available through Codex without the plugin.
3. In Codex, say **Start FORGE Creative Partner** and describe your own project or task. The [Quickstart](docs/QUICKSTART.md) also shows how to prepare your files from the terminal and reopen saved work. English and Simplified Chinese are supported.

Try asking, “I’m making a side-scrolling platformer. Help me plan the first jump sequence,” or “I’m making a realistic Souls-like. Help me check the first encounter from the third-person camera.” You can also bring an existing asset library and ask what can serve your next level.

## What you can use today

- **Local Agent.** Use FORGE in Codex with your own project folder and files. The optional canvas shows the project’s references, revision history, asset list, and registered downloads.
- **Browser workflow.** Start with a blank project, add references, and export a Markdown handoff or a reusable project JSON file. Agent sessions run in Codex.
- **Engine handoff.** Generate a sample import package for Unity or Unreal Engine 5. Compile, import, and test it inside your target editor. See the [Quickstart](docs/QUICKSTART.md#optional-engine-handoff) for the handoff command and the checks you need to run.

## Developer check

Run from the repository root. The core scripts use Node's built-in modules. The full suite also uses Git and a local loopback listener.

```sh
node apps/cli/forge.mjs help
node apps/cli/forge.mjs check-card
node --test tests/*.test.mjs
```

## License

FORGE source, documentation, and original text workflow examples are available under the [MIT License](LICENSE). Video, cover artwork, branding, and external software or assets retain their respective rights and licenses. The separately distributed Codex-Canvas plugin retains its own license.
