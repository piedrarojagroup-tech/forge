#!/usr/bin/env python3
"""Read pinned CCGS resources and resolve config against an explicit project.

No model/API calls, project writes, template installation or hook registration.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile

ROOT = Path(__file__).resolve().parents[1]
ALIASES = {"help": "next-step", "settings": "project-settings", "changelog": "write-changelog"}
CONFIG_KEYS = {
    "rigor", "review_mode", "automation", "workflow", "docs.density",
    "story_granularity", "qa.level", "team.size", "project.stage",
    "automation_always_ask", "engine", "testing.strict", "performance.enforce",
    "cert_tier", "platform.cert_tier", "system_overrides", "gate_level",
    "engine_values", "specialists", "engine_row", "review_gate", "input_methods",
    "perf_budgets",
}


def digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def safe_name(value: str) -> str:
    p = PurePosixPath(value)
    if not value or p.is_absolute() or ".." in p.parts or "\\" in value or ":" in value:
        raise ValueError("Use a relative upstream resource path without '..', backslashes or a drive.")
    return str(p)


class Source:
    def __init__(self):
        self.meta = json.loads((ROOT / "assets/upstream.json").read_text(encoding="utf-8"))
        archive_name = safe_name(self.meta["archive"])
        if "/" in archive_name:
            raise ValueError("Archive must be a single filename.")
        self.archive = ROOT / "assets" / archive_name
        if digest(self.archive.read_bytes()) != self.meta["archive_sha256"]:
            raise ValueError("Pinned upstream archive hash mismatch; do not use it as verified source.")
        self.tar = tarfile.open(self.archive, "r:gz")
        self.members = {}
        for item in self.tar.getmembers():
            name = safe_name(item.name)
            if name in self.members:
                raise ValueError("Duplicate resource path: " + name)
            if not (item.isfile() or item.isdir()):
                raise ValueError("Unsupported archive entry: " + name)
            self.members[name] = item

    def read(self, name: str) -> bytes:
        name = safe_name(name)
        item = self.members.get(name)
        if not item or not item.isfile():
            raise ValueError("No source file at " + name)
        if item.size > 4_000_000:
            raise ValueError("Source file too large for this reader.")
        f = self.tar.extractfile(item)
        if f is None:
            raise ValueError("Unable to read " + name)
        return f.read()

    def validate_catalog(self):
        for kind in ("roles", "workflows"):
            seen = set()
            for item in self.meta[kind]:
                name = item["name"]
                if not re.fullmatch(r"[a-z0-9][a-z0-9-]*", name) or name in seen:
                    raise ValueError("Invalid or duplicate catalog name: " + name)
                seen.add(name)
                self.read(item["path"]).decode("utf-8")


def show_json(value):
    print(json.dumps(value, ensure_ascii=False, indent=2))


def run_config(source: Source, root_arg: str, keys: str | None, system: str | None):
    project = Path(root_arg).expanduser().resolve(strict=True)
    if not project.is_dir() or project == ROOT or ROOT in project.parents:
        raise ValueError("--project-root must be the real project directory, outside this skill.")
    bash = shutil.which("bash")
    if not bash:
        raise ValueError("Bash unavailable. Use config-resolution.md and actual project settings; automatic resolution did not run.")
    if keys and not re.fullmatch(r"[a-z_][a-z0-9_.]*(,[a-z_][a-z0-9_.]*)*", keys):
        raise ValueError("--keys requires comma-separated config labels.")
    if keys and set(keys.split(",")) - CONFIG_KEYS:
        raise ValueError("Unknown config labels: " + ", ".join(sorted(set(keys.split(",")) - CONFIG_KEYS)))
    if system and not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_-]*", system):
        raise ValueError("--system requires a simple system name.")
    input_paths = ["project.yaml", "project.local.yaml", "production/review-mode.txt",
                   "production/stage.txt", ".claude/docs/technical-preferences.md"]
    def fingerprints():
        return {name: digest((project / name).read_bytes()) if (project / name).is_file() else None
                for name in input_paths}
    before = fingerprints()
    # Never use the resolver's direct entry point: it can fall back to the
    # vendor template. Source it with cwd explicitly fixed to the real project.
    resources = [".claude/hooks/yaml-helper.sh", ".claude/engines/engines.tsv", ".claude/scripts/engine-row.awk"]
    with tempfile.TemporaryDirectory(prefix="game-studios-config-") as temp:
        temp_root = Path(temp)
        for name in resources:
            dest = temp_root / name
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(source.read(name))
        env = {k: v for k, v in os.environ.items()
               if k not in ("BASH_ENV", "ENV") and not k.startswith("BASH_FUNC_")}
        env["CLAUDE_PROJECT_DIR"] = str(project)
        argv = [bash, "--noprofile", "--norc", "-c",
                'source "$1"\n_yaml_helper_python="$2"\nshift 2\nresolve_config "$@"',
                "game-studios-config", str(temp_root / resources[0]), sys.executable]
        if keys:
            argv += ["--keys", keys]
        if system:
            argv += [system]
        result = subprocess.run(argv, cwd=project, env=env, capture_output=True, text=True, timeout=45)
    if before != fingerprints():
        raise ValueError("Project config changed during resolution; retry against a stable version.")
    if result.returncode != 0 or not result.stdout.strip():
        raise ValueError("Resolver failed: " + (result.stderr.strip() or str(result.returncode)))
    if not keys and "notes:" not in result.stdout:
        raise ValueError("Resolver did not return diagnostic notes; settings are unverified.")
    diagnostics = [line[len("notes:"):].strip() for line in result.stdout.splitlines()
                   if line.startswith("notes:")]
    if keys and not any(re.match(r"^[a-z_][a-z0-9_.-]*:", line) for line in result.stdout.splitlines()):
        raise ValueError("Resolver did not return any requested config values.")
    show_json({"project_root": str(project), "upstream_revision": source.meta["revision"],
               "config_inputs_sha256": before, "settings": result.stdout.strip(),
               "diagnostics": diagnostics or ["No warnings reported; upstream omits notes in a successful terse result."],
               "stderr": result.stderr.strip(),
               "interpretation": "Read provenance and notes. Defaults and warnings are not accepted project decisions. Session/user authorization governs actions.",
               "project_files_written": False})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("doctor", help="Verify pinned source and catalog.")
    listing = sub.add_parser("list", help="List workflows or roles.")
    listing.add_argument("--kind", choices=("workflows", "roles"), default="workflows")
    listing.add_argument("--query", default="")
    reader = sub.add_parser("read", help="Read source; shell placeholders are not executed.")
    target = reader.add_mutually_exclusive_group(required=True)
    target.add_argument("--path")
    target.add_argument("--workflow")
    target.add_argument("--role")
    reader.add_argument("--start", type=int, default=1)
    reader.add_argument("--lines", type=int, default=160)
    cfg = sub.add_parser("config", help="Resolve settings for an explicit real project.")
    cfg.add_argument("--project-root", required=True)
    cfg.add_argument("--keys")
    cfg.add_argument("--system")
    args = parser.parse_args()
    source = Source()
    try:
        if args.command == "doctor":
            source.validate_catalog()
            show_json({"source_verified": True, "repository": source.meta["repository"],
                       "revision": source.meta["revision"], "version": source.meta["version"],
                       "canonical_workflows": len(source.meta["workflows"]) - len(ALIASES),
                       "aliases": ALIASES, "roles": len(source.meta["roles"]),
                       "source_files": sum(x.isfile() for x in source.members.values()),
                       "python": sys.version.split()[0], "bash_available": bool(shutil.which("bash")),
                       "hooks_installed_by_adapter": False,
                       "not_verified": ["user_local_machine", "engine_runtime", "all_workflow_behaviors"]})
        elif args.command == "list":
            found = [x for x in source.meta[args.kind]
                     if args.query.lower() in (x["name"] + " " + x["description"]).lower()]
            for item in found:
                suffix = " (alias of " + ALIASES[item["name"]] + ")" if item["name"] in ALIASES else ""
                print(item["name"] + suffix + ": " + item["description"])
            print("\n" + str(len(found)) + " matching " + args.kind)
        elif args.command == "read":
            if args.start < 1 or not 1 <= args.lines <= 600:
                raise ValueError("--start must be positive; --lines must be between 1 and 600.")
            if args.path:
                path = args.path
            else:
                kind = "workflows" if args.workflow else "roles"
                name = args.workflow or args.role
                matches = [x["path"] for x in source.meta[kind] if x["name"] == name]
                if not matches:
                    raise ValueError("Unknown " + kind + " name: " + name)
                path = matches[0]
            lines = source.read(path).decode("utf-8").splitlines()
            start = args.start - 1
            stop = min(len(lines), start + args.lines)
            print("SOURCE REFERENCE: " + path + " @ " + source.meta["version"])
            print("Apply SKILL.md and references/codex-adapter.md; Claude grants and shell placeholders are not executed.\n")
            for i in range(start, stop):
                print(str(i + 1) + ": " + lines[i])
            print("\nLines " + str(args.start) + "-" + str(stop) + " of " + str(len(lines)))
        elif args.command == "config":
            run_config(source, args.project_root, args.keys, args.system)
    finally:
        source.tar.close()


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, tarfile.TarError, subprocess.TimeoutExpired) as exc:
        print(json.dumps({"error": str(exc)}, ensure_ascii=False), file=sys.stderr)
        sys.exit(2)
