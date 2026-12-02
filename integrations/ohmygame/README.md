# Local playtest with OhMyGame

FORGE prepares a separate Web-build copy for OhMyGame. Run this from your FORGE folder after you have a playable HTML file or a static build directory containing `index.html`.

```sh
node apps/cli/forge.mjs ohmygame prepare path/to/build path/to/playtest-copy --brief path/to/checks.md
```

The brief is optional. The output folder must be new, with an existing parent. Choose a build that you developed or already trust before you run it. Point the command at the finished Web build, so the copy has only the files needed to run it. For a single-file build the entry is renamed to `index.html`. For a folder, ordinary Web assets retain their relative paths. The copy includes an OhMyGame project type, a test checklist, and a hash manifest for the copied files.

## Test in the same Codex conversation

1. Install the desktop app from the [official download page](https://www.ohmygame.ai/docs/install/). In OhMyGame choose **Import folder**, select the new folder, and start the Web preview.
2. In OhMyGame go to **Settings → MCP Server → Connect**. Run the command shown for Codex and reopen the project conversation if the tools are missing. Use the official launcher, which handles the local app connection and its credentials.
3. Ask FORGE to playtest the copy. In the conversation, select the registered copy with `ohmygame-studio`’s `open_project` and check its path with `get_project`. Then use `game_use` to open the player, perform the checks, capture the result, and close the player.
4. In FORGE, attach the screenshot and findings to the same project object as the build and checklist through the existing output registration workflow. Keep each tested revision linked to its source. Fix project code in the original workspace and prepare another copy for retesting.

You can check standard macOS installation locations with `node apps/cli/forge.mjs ohmygame status`. Launcher presence is separate from project binding or completed gameplay.

Upstream: [WhiteTowerAI/ohmygame](https://github.com/WhiteTowerAI/ohmygame), Apache-2.0. The bridge uses the documented [external-agent MCP contract](https://github.com/WhiteTowerAI/ohmygame/blob/main/docs/external-agents.md) and public [project import format](https://github.com/WhiteTowerAI/ohmygame/blob/main/docs/runtime.md). Installing OhMyGame remains separate. FORGE ships its own bridge and does not vendor upstream source or artwork. Media providers require their own authorization.

## Record and recheck a local playtest

FORGE can record a playtest of the prepared Web build from a browser. For a local run, record the selected project object, each expected and observed behavior, and the evidence path. Use `recordLocalPlaytest` in `record-playtest.mjs`, or pass a JSON record to `node integrations/ohmygame/record-playtest.mjs run.json`. The report is registered in the original project's files under the selected object's ID and visible from the workbench's playtest check.

The record requires `project`, `thread`, `assetId`, `folder`, `question`, and `method` (`scripted-browser`, `developer-play`, or `first-time-player`). Each `steps` entry has `action`, `expected`, `observed` and `result` (`passed`, `failed`, or `untested`). Optional `evidence` paths refer to files in the project. The helper validates the original canvas binding and hashes every file in the prepared build before recording results.

## Record a playtest in FORGE

Use the actual browser or desktop preview. Open the first actionable screen, exercise the player action and its consequence, and capture what you observed. FORGE can save the result alongside the active canvas object after checking the exact build files and evidence paths.

```sh
node integrations/ohmygame/record-playtest.mjs path/to/playtest-run.json
```

A run identifies the FORGE project folder, thread and canvas object. The prepared build and any evidence files live inside the project. Add one result per action with the expected and observed behavior. Mark an action `untested` until it has actually been tried.

```json
{
  "project": ".",
  "thread": "current-thread",
  "assetId": "selected-canvas-object-id",
  "folder": "outputs/current-thread/07-demo/playtest-copy",
  "question": "Can the player return after choosing the wrong door?",
  "method": "scripted-browser",
  "steps": [{
    "action": "Choose the wrong door and press Return",
    "expected": "The player returns to the intersection.",
    "observed": "The intersection reappeared and both choices were available.",
    "result": "passed"
  }],
  "evidence": []
}
```

Use `scripted-browser`, `developer-play`, or `first-time-player` for the method. Use `passed`, `failed`, or `untested` for individual results. The recorder pins the build and supplied evidence by hash, saves a versioned Markdown report in Project Files, and names the first failed or pending check as the next action. A browser script can exercise gameplay behavior. A first-time player is needed to observe whether someone understood what to do.
