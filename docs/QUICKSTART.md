# FORGE Quickstart

Bring your own idea, artwork, game prototype, or asset library. FORGE starts from your goal and carries forward choices you have already made.

## Install the FORGE Skill in Codex

Send Codex this message.

```text
$skill-installer install https://github.com/piedrarojagroup-tech/forge/tree/main/skills/forge-creative-partner
```

Open your project after installation and say **$forge-creative-partner** followed by the task you want help with. For example, “Help me compare the two routes in these level sketches.” The Skill runs in Codex. The setup below is for the separate local workspace and optional native canvas.

## Try the workflow first

Open the [blank project board](https://piedrarojagroup-tech.github.io/forge/site/try/). Add your own project goal, decision, or reference. Download a Markdown handoff when you want to share one. The board saves work in this browser, and you can export a project JSON file to open it elsewhere. The FORGE Agent runs in Codex.

## 1. Open FORGE

Install Node.js 24 and Git. Sign in to the Codex desktop app, then open the folder that contains `AGENTS.md` as a project. To use the canvas in the side panel, enable Codex-Canvas separately if it is available to you. The main creative conversation starts in Codex chat.

Start a conversation with **Start FORGE Creative Partner** and describe your project in your own words. You can also prepare a local starting brief with the CLI.

```sh
node apps/cli/forge.mjs first-run own --idea "I am making a side-scrolling platformer. Help me plan the first jump sequence."
```

Open the same folder in Codex and paste the `codexPrompt` from the command's output into your conversation. The output also lists the prepared files and their locations. Keep the `previewId` and the Codex conversation together so you can find the same work again.

```sh
node apps/cli/forge.mjs first-run resume PREVIEW-ID
```

Try **Use English for this project** or **请用中文** to set the working language. Continue the creative decision in the original Codex conversation.

## 2. Choose what to work on

| Starting point | Example request |
| --- | --- |
| Concept or reference images | “Help me compare these silhouettes for the main character before I commit to one.” |
| A gameplay idea | “I’m making a realistic Souls-like. Help me make the first opponent’s attack readable from my third-person camera.” |
| Existing assets | “Inventory these models. Which can I use for two different spaces, and what needs changing?” |

To start with your own material, use `first-run own` and pass `--idea`, `--image`, or both.

```sh
node apps/cli/forge.mjs first-run own --idea "Help me review this character silhouette" --image ./sketch.png
```

Run the returned prompt in a fresh Codex conversation. When you are building a game, confirm a short brief that describes what the player does, what the camera shows, and what you want to test.

## 3. Edit and review your canvas

With Codex-Canvas enabled, open the side panel after agreeing on the brief. Drag and zoom to organize the board. Add a reference or mark a specific area, then explain the change in the same chat. Ask FORGE to show the old and new reference, which tasks are affected, and the checks each teammate should run. Approve a change when it reflects your intent.

Use **Summarize assets** to see what can be reused as-is, what needs adapting, and what you need to make. Use **Files & downloads** to find registered local files and versions. **Images & PSD** shows attached image and Photoshop revisions. Register an exported file to add it to the file list.

## 4. Hand off one task

When you are ready to delegate, ask for a brief with an owner, quantity, references, expected file, and a check. Pick roles that match your project.

| Teammate | Example brief |
| --- | --- |
| Concept artist | Draw two silhouettes for the lead character and check which reads better at gameplay size. |
| 3D artist | Adapt one existing prop and deliver the editable variant, recording which dimensions and materials carry over. |
| Level or interaction designer | Block out three jumps and verify that the landing for each is visible before takeoff. |

Ask FORGE to register finished files when you want them listed in the handoff. Local exports are grouped by conversation under `outputs/<thread>/`. Record the actual test result before calling a deliverable ready.

## Try it without an Agent session

Open [the included investigation demo](../examples/changan-demo/index.html) directly from an extracted release in your browser. It illustrates a short player route with evidence, feedback, and a conclusion. The release package includes the English edition. You can also follow the [online walkthrough](https://piedrarojagroup-tech.github.io/forge/site/) or try the [preview testing guide](TESTING.md).

## Optional engine handoff

Run the following from the repository root to prepare a sample package in a new local output directory. Supply `--engine unity` or `--engine unreal` for one engine. A custom Blender source can be supplied with `--blend` instead of `--geometry` when a compatible local Blender installation is available.

```sh
python3 integrations/unity/stage_handoff.py --geometry examples/changan-art/geometry.json --output ./forge-engine-sample
```

The package carries static geometry, placement, and the sample investigation path. Keep your original scene for complex materials, textures, rigs, and animation. Import into the target editor and check compile status, materials, collision, and the complete player route. Record the result separately from package generation.
