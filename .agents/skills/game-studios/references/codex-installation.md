# Install into the intended Codex environment

## Host and scope

Check actual OS, workspace, Codex version, skill location and Codex settings directory. A remote Linux session cannot establish installation on a separate Mac. Account skill installation and native role files are separate operations.

Official docs specify personal roles in `~/.codex/agents/` (or configured Codex home), each with `name`, `description` and `developer_instructions`. Personal filesystem skills use `~/.agents/skills/`; account-managed ChatGPT skills use the provided skill installation mechanism. Do not duplicate one skill in multiple discoverable locations.

Sources: https://learn.chatgpt.com/docs/build-skills and https://learn.chatgpt.com/docs/agent-configuration/subagents . Check installed-version support before modifying native configuration.

## Installation

Use actual paths; do not reassign system `HOME` or `CODEX_HOME` variables.

```bash
python3 "$SKILL_ROOT/scripts/studio.py" doctor
python3 "$SKILL_ROOT/scripts/install_codex.py" status --codex-home "$CODEX_SETTINGS_DIR"
python3 "$SKILL_ROOT/scripts/install_codex.py" install --codex-home "$CODEX_SETTINGS_DIR"
python3 "$SKILL_ROOT/scripts/install_codex.py" install --codex-home "$CODEX_SETTINGS_DIR" --apply
```

The request authorizes a conflict-free install. Preview is a preflight, not another approval gate. Preserve conflicting files and explain the precise conflict. Do not overwrite unrelated roles or reset global config.

Namespaced `gs-<role>.toml` files inherit model and permissions, and read this adapter before the source role. Original workflow files remain in an archive to prevent accidental discovery as unadapted skills. Installation does not install Claude Code, register hooks, replace project instructions, change billing/auth or run an engine.

## Verification and maintenance

Run `status` and `doctor`. Open a fresh Codex session when needed and use native discovery/config diagnostics if available. Then perform one authorized production task, inspect its outputs, and distinguish discovery from behavior evidence.

Moving the skill can invalidate paths in installed role files. The installer treats existing different files as conflicts. After a requested move, remove unchanged adapter-owned roles before reinstalling from the new location; preserve manual edits.

```bash
python3 "$SKILL_ROOT/scripts/install_codex.py" uninstall --codex-home "$CODEX_SETTINGS_DIR"
python3 "$SKILL_ROOT/scripts/install_codex.py" uninstall --codex-home "$CODEX_SETTINGS_DIR" --apply
```

Uninstall only when requested. It removes unchanged adapter-owned files and preserves user modifications; it does not delete projects or source skills.

## Local continuation without local access

Complete accessible creation, installation and tests first, then state which environment was changed. Provide one local Codex request to locate `game-studios`, verify its host/version, install roles and check discovery. If the local session cannot find this skill, report that availability gap rather than inventing a path or cloning an unrelated fork. Do not require an API key; the adapter itself makes no model API calls.
