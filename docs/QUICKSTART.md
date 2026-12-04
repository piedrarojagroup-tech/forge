# FORGE Quickstart

Bring your own idea, artwork, game prototype, or asset library. FORGE starts from your goal and carries forward choices you have already made.

## Install the FORGE Skill in Codex

Send Codex this message.

```text
$skill-installer install https://github.com/piedrarojagroup-tech/forge/tree/main/skills/forge-creative-partner
```

Open your project after installation and say **$forge-creative-partner** followed by the task you want help with. For example, “Help me compare the two routes in these level sketches.” The Skill runs in Codex. The setup below is for the separate local workspace and optional native canvas.

## Start in conversation

Open the FORGE project folder in Codex and say **Start FORGE**. You can start with a new idea, an existing project, or one asset you want help with. For ChatGPT and optional boards, see [Start here](../START-HERE.md).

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

## Use a board when you need one

Ask FORGE to open a board in the current chat. Choose **Open Canvas** for a local Codex board, **Miro** to use your connected board, or **Continue in chat**. FORGE remembers the choice for that project conversation.

### Local Open Canvas tools

The first visit to the art board opens a short tour. **Board guide** in the top bar reopens it. It links to the free canvas, the project relationships and the production assistant. Expand **Local production tools** to see which executables FORGE found without starting an editor.

In the Codex canvas, drop in a reference image, add a palette or a note with the left toolbar, then use the connection tool to select two objects. For example, link a prop reference to its location or production task. Use the board selector to return to a saved reference board.

Use **Codex** in the purple sidebar to search project entities, their aliases, tags, and linked references. **Timeline** and **Calendar** work on the same event cards. A game date and production order can be recorded independently.

Open **Production editor** and pick the scene or task in the outline. Its linked objects and names mentioned in the draft appear on the right. Open a reference there to compare it with the text, then return to the canvas. The editor can save document versions, filter work by status, and export the open document to Word, EPUB, or Markdown. Print opens the system PDF workflow.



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

On the art board, open **Production assistant** and ask one concrete question under **Check project**. A saved finding is shown only when the same board and source revisions match. For a new question or revision, use **Continue in Codex** to bring the question and original source references into the current conversation. Ask for a judgment, one change and a way to verify it in the intended view.

Use **Summarize assets** to see what can be reused as-is, what needs adapting, and what you need to make. Use **Files & downloads** to find registered local files and versions. **Images & PSD** shows attached image and Photoshop revisions. Register an exported file to add it to the file list.

## 4. Hand off one task

Describe the result you want in your own words. FORGE turns it into a brief with the owner, quantity, references, expected file and acceptance check, then selects the relevant roles from your project and task. You can name a preferred role or tool when you have one; you do not need to know the team structure to get started.

| Teammate | Example brief |
| --- | --- |
| Concept artist | Draw two silhouettes for the lead character and check which reads better at gameplay size. |
| 3D artist | Adapt one existing prop and deliver the editable variant, recording which dimensions and materials carry over. |
| Level or interaction designer | Block out three jumps and verify that the landing for each is visible before takeoff. |

Ask FORGE to register finished files when you want them listed in the handoff. Local exports are grouped by conversation under `outputs/<thread>/`. Record the actual test result before calling a deliverable ready.

## Try it without an Agent session

Open [the included investigation demo](../examples/changan-demo/index.html) directly from an extracted release in your browser. It illustrates a short player route with evidence, feedback, and a conclusion. The release package includes the English edition. You can also follow the [online walkthrough](https://piedrarojagroup-tech.github.io/forge/site/) or try the [preview testing guide](TESTING.md).

## Model and review an asset

Bring the approved art or saved `.blend` to the current FORGE project. Ask FORGE to prepare the graybox, refine a selected part, or review the saved revision. The local modeling workflow uses the bundled Blender guides in phase order. It checks the form before polish and returns graybox views, a wireframe sheet and mesh findings from the saved file. Use a reference-matched view for a silhouette judgment, and choose the game review profile when UV and material checks are in scope. See the [modeling workflow](../skills/forge-creative-partner/references/modeling.md).

For a complete asset or a material and render pass on an existing model, see the [asset production workflow and example request](ASSET_PRODUCTION.md). It covers realistic, painterly and graphic styles and starts from the step you already reached.

## Optional engine handoff

### Inspect the current Blender scene in Codex

On the configured Mac, open this FORGE folder as the project in a new Codex session. Open a saved `.blend` from this workspace in Blender. Ask FORGE to read the active scene with `forge_blender`, list matching objects or report the selected object's dimensions and materials. Check the file name it reports before using the result.

The **FORGE Blender Inspection** extension answers only read requests for a scene in this workspace. It uses local project files for communication, so Blender can stay offline. The project-level Codex configuration and its Python runtime are local to this Mac. A new conversation can reuse the saved project files and original board without starting another design or replacing a prior revision.

Verified on the Rainpost test copy opened in Blender 5.2.2 LTS. The MCP returned the active file, scene, object counts, and a named object's dimensions and materials. Continue from the original project records when you open a fresh conversation.

### Check executables and prepare engine files

In Codex, say “check the production tools for this project.” FORGE uses the active Codex session and discovers executables in the current PATH and common installation locations. Nonstandard installs can use a session-specific binary path. Setup does not install software or update account, editor or project settings.

```sh
node apps/cli/forge.mjs tools
node apps/cli/forge.mjs tools verify blender
node apps/cli/forge.mjs tools verify godot
```

| Tool | How FORGE uses it after the work is approved | Observable check |
| --- | --- | --- |
| Codex | Use the current signed-in conversation, working tree and selected model. Select the production workflow with `task-brief`. `FORGE_CODEX_BIN` selects a nonstandard local CLI. | A reply from the current session, or the local version probe when checking the CLI alone. |
| Blender | Use the discovered executable or `BLENDER_BIN`. Open the supplied file in a separate background process with `--factory-startup --disable-autoexec` and write changes to a versioned copy. | Reopen the output and check the relevant scene, objects or export. |
| Godot | Use the discovered executable or `FORGE_GODOT_BIN`. With the approved project copy run `--headless --editor --path <copy> --import`, then run the target scene or project test under that same copy. Send runtime logs to the copy with `--log-file <copy>/forge-run.log`. | Import completes and the scene or test reports the expected result. |
| Unreal Engine 5 and Unity | Use the detected editor or the session-specific `FORGE_UNREAL_BIN` or `FORGE_UNITY_BIN`. Prepare a versioned handoff first, then apply it to the selected editor project copy. | The editor opens that project, compiles as needed and runs the target interaction. A detected executable alone does not establish compatibility. |

Run the following from the repository root to prepare a sample package in a new local output directory. Supply `--engine unity` or `--engine unreal` for one engine. A custom Blender source can be supplied with `--blend` instead of `--geometry` when a compatible local Blender installation is available.

```sh
python3 integrations/unity/stage_handoff.py --geometry examples/changan-art/geometry.json --output ./forge-engine-sample
```

The package carries static geometry, placement, and the sample investigation path. Keep your original scene for complex materials, textures, rigs, and animation. Import into the target editor and check compile status, materials, collision, and the complete player route. Record the result separately from package generation.
