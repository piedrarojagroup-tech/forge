---
name: game-studios
description: Use Claude Code Game Studios workflows and specialist roles in Codex, including installation, existing game adoption, art direction, asset specs, design changes, engineering handoffs and evidence review. Works alone or as FORGE's production toolkit while preserving the creator's existing project and decisions.
---

# Game Studios for Codex

This is a Codex adaptation of MIT-licensed Claude Code Game Studios v1.3.0, pinned to `abc0de79d6ceb0b5d7aa693945849b3937afbe6a`. It bundles 75 canonical workflows, three aliases and 49 specialist role definitions as reference resources. Those resources are not 49 running workers or proof that every workflow or engine integration works in Codex.

## Start with the real task

1. Read the current project's instructions, relevant artifacts and latest accepted decisions. Establish the actual project root from the active workspace or user-provided location. Do not mistake this skill, upstream resources or a historical checkout for the user's active project.
2. If FORGE is in use, load its installed skill first. FORGE owns creative discussion, the original board and identifiers, project continuity and acceptance. Use Game Studios for a bounded production task inside that context. Preserve Art-First and Gameplay-First. Do not restart onboarding or replace the canvas.
3. Read [the Codex adapter](references/codex-adapter.md) before interpreting any source workflow or role. Its mappings replace Claude-specific mechanics. Respect existing user authorization: do not copy upstream per-file permission loops into an authorized task. Ask only about consequential unresolved choices.
4. Choose a relevant workflow and the smallest useful set of roles using [the task routing guide](references/task-routing.md). Simple discussion does not need a studio hierarchy or boilerplate records.
5. Read the selected source, resolve required config against the explicit real project, then execute the authorized scope with concrete outputs. Independently check the relevant facts or behavior before reporting completion.

## Read bundled resources

Set `SKILL_ROOT` to the actual directory containing this file. Quote paths and use the available Python 3 interpreter.

```bash
python3 "$SKILL_ROOT/scripts/studio.py" doctor
python3 "$SKILL_ROOT/scripts/studio.py" list --kind workflows --query asset
python3 "$SKILL_ROOT/scripts/studio.py" read --workflow asset-spec --start 1 --lines 160
python3 "$SKILL_ROOT/scripts/studio.py" read --role technical-artist
python3 "$SKILL_ROOT/scripts/studio.py" read --path .claude/docs/config-resolution.md
python3 "$SKILL_ROOT/scripts/studio.py" config --project-root "$PROJECT_ROOT"
```

Read later ranges as needed; the first 160 lines may not be the entire workflow. Source `references/foo.md` is relative to that source workflow directory: read `.claude/skills/<workflow>/references/foo.md`. Keep the archive immutable; project outputs belong in the real project.

`config` runs the pinned read-only resolver from the explicit project directory and returns source fingerprints, values, provenance and warnings. Read those warnings: command success does not imply a configured or accepted project. Without Bash, report automatic resolution unavailable and use the documented precedence with actual project files. Never use the vendor's template config as user configuration.

## Install native Codex roles when requested

Read [the installation reference](references/codex-installation.md). Account skill installation does not prove that the user's separate computer received local files. Detect the actual execution host first.

```bash
python3 "$SKILL_ROOT/scripts/install_codex.py" status --codex-home "$CODEX_SETTINGS_DIR"
python3 "$SKILL_ROOT/scripts/install_codex.py" install --codex-home "$CODEX_SETTINGS_DIR"
python3 "$SKILL_ROOT/scripts/install_codex.py" install --codex-home "$CODEX_SETTINGS_DIR" --apply
```

Preview is a preflight, not a repeated approval request: the installation request authorizes the conflict-free apply step. This installs namespaced `gs-*` roles inheriting parent model and permissions, without modifying global config or registering Claude hooks. Open a fresh Codex session to load new roles when required. Verify native discovery when exposed; file installation is not a running worker test.

## Deliver with evidence

- Give workers actual inputs, output paths, accepted constraints, existing authorization and observable acceptance criteria. Do not launch all roles or repeatedly review simple work.
- Distinguish role instructions read, workers actually executed, outputs inspected and runtime tests actually run. A worker's self-report alone proves none of these.
- In FORGE, reuse its current task/checkpoint format and artifact checker where appropriate. Do not introduce a competing status system.
- Trace affected art/gameplay/engineering dependencies and update only the authorized affected work. Keep unaccepted proposals labeled as proposals.
- Report results, checks and material limits. Do not claim engine execution, local computer installation, cross-platform compatibility or superiority without evidence.

## Source and updates

See [the source notice](references/source-notice.md), `assets/UPSTREAM-LICENSE.txt` and `assets/upstream.json`. Updates are explicit: inspect a proposed revision and repeat compatibility checks before changing the pinned payload. Preserve upstream attribution in redistributed FORGE packages. Keep this adapter separate from product UI and application source until a repository integration is actually requested and its target identified.
