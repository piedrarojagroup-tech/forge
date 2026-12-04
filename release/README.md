# Build the FORGE source preview

Install Node.js 24, Git and Python 3. From the project root, choose a new destination:

```sh
python3 release/prepare.py releases/FORGE-source-preview
```

The command reads `source-files.txt`, stages those files in a fresh directory, runs the tests, and packages the visual-first FORGE Agent. A successful build produces a directory and ZIP with a `SHA256SUMS` manifest. Update `source-files.txt` when the public files or tests change.

Confirm the license and rights for the source, documentation and media before distributing them publicly. Use the staged source tree for the public repository. The GitHub Actions workflow builds a new archive, checks the extracted files, installs it, and runs the tests again on macOS and Linux.

Keep board history, working PSDs, private projects, generated assets, login data, internal documents and third-party downloads in their current workspace. Distribute the separately maintained native canvas plugin through its own release channel.

Before sharing a new Agent package, extract it into a clean folder and follow START-HERE.md. Verify that a fresh thread starts from the creator's supplied material, supports visual-first and Gameplay-First entry, and keeps saved choices when reopened. The archive must omit private projects, reference media, playable builds and thread links.

## Synchronize the public repository

Compare the freshly prepared distribution with the latest remote branch. The development workspace contains private research and local projects; its dirty-file count is not an upload list. Preserve remote changes and synchronize only reviewed distribution files. Keep routing references and entry templates in `source-files.txt` so rebuilding the package retains the same behavior.

Check the actual CLI executable, signed-in account and target repository before diagnosing access. A CLI outside the current PATH can still be installed. A connector's permissions describe that connection, not every signed-in account. Use the existing authorized publishing channel; if it is the owner's browser, upload changed files into their matching repository directories on one integration branch, then review and merge the complete pull request. Keep authentication secrets inside the normal sign-in mechanism. Read back the merged files and verify them against `SHA256SUMS` before reporting synchronization complete.
