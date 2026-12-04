# Build the FORGE source preview

Install Node.js 24, Git and Python 3. From the project root, choose a new destination:

```sh
python3 release/prepare.py releases/FORGE-source-preview
```

The command reads `source-files.txt`, stages those files in a fresh directory, runs the tests, and packages the visual-first FORGE Agent. A successful build produces a directory and ZIP with a `SHA256SUMS` manifest. Update `source-files.txt` when the public files or tests change.

Confirm the license and rights for the source, documentation and media before distributing them publicly. Use the staged source tree for the public repository. The GitHub Actions workflow builds a new archive, checks the extracted files, installs it, and runs the tests again on macOS and Linux.

Keep board history, working PSDs, private projects, generated assets, login data, internal documents and third-party downloads in their current workspace. Distribute the separately maintained native canvas plugin through its own release channel.

Before sharing a new Agent package, extract it into a clean folder and follow START-HERE.md. Verify that a fresh thread starts from the creator's supplied material, supports visual-first and Gameplay-First entry, and keeps saved choices when reopened. The archive must omit private projects, reference media, playable builds and thread links.
