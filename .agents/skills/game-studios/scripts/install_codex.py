#!/usr/bin/env python3
"""Preview/install/uninstall Game Studios role TOMLs in an explicit Codex home.

No models, permissions, hooks, config files, or project instructions are installed.
Only --apply mutates the target. A manifest tracks files created by this helper;
matching pre-existing files are usable but are never adopted for later deletion.
"""

from __future__ import annotations

import argparse
from contextlib import contextmanager
import hashlib
import json
import os
from pathlib import Path
import re
import shlex
import stat
import sys
import tempfile


SKILL_ROOT = Path(__file__).resolve().parent.parent
MANIFEST_NAME = "game-studios-agents.json"
LOCK_NAME = ".game-studios-agents.lock"
OWNER = "game-studios-codex-agents"
ROLE_NAME = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*")
AGENT_FILE = re.compile(r"gs-[a-z0-9]+(?:-[a-z0-9]+)*\.toml")
SHA256 = re.compile(r"[0-9a-f]{64}")


class InstallError(RuntimeError):
    """An invalid source or unsafe target; no implicit repair is attempted."""


def digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def read_regular(path: Path) -> bytes | None:
    """Do not read through a symlink or accept directories as owned files."""
    try:
        info = path.lstat()
    except FileNotFoundError:
        return None
    if not stat.S_ISREG(info.st_mode):
        raise InstallError(f"Expected a regular file, found another path type: {path}")
    flags = os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_BINARY", 0)
    with os.fdopen(os.open(path, flags), "rb") as stream:
        if not stat.S_ISREG(os.fstat(stream.fileno()).st_mode):
            raise InstallError(f"Path changed while reading: {path}")
        return stream.read()


def checked_home(codex_home: str | Path) -> Path:
    home = Path(os.path.abspath(os.path.expanduser(str(codex_home))))
    for path in (home, home / "agents"):
        if path.is_symlink() or (path.exists() and not path.is_dir()):
            raise InstallError(f"Target must be a directory, not a link or file: {path}")
    return home


def load_upstream(skill_root: Path = SKILL_ROOT) -> dict:
    path = skill_root / "assets" / "upstream.json"
    raw = read_regular(path)
    if raw is None:
        raise InstallError(f"Missing upstream catalog: {path}")
    data = json.loads(raw)
    if not isinstance(data, dict):
        raise InstallError("Upstream catalog must be an object.")
    for field in ("repository", "revision", "version", "archive_sha256"):
        if not isinstance(data.get(field), str) or not data[field].strip():
            raise InstallError(f"Upstream catalog is missing {field}.")
    if not SHA256.fullmatch(data["archive_sha256"]):
        raise InstallError("Invalid upstream archive digest.")
    roles = data.get("roles")
    if not isinstance(roles, list) or len(roles) != 49:
        raise InstallError("This pinned adapter requires the complete 49-role catalog.")
    names: set[str] = set()
    for role in roles:
        if not isinstance(role, dict):
            raise InstallError("Invalid role catalog entry.")
        name = role.get("name", "")
        if not isinstance(name, str) or not ROLE_NAME.fullmatch(name) or name in names:
            raise InstallError(f"Invalid or duplicate role name: {name!r}")
        if role.get("path") != f".claude/agents/{name}.md":
            raise InstallError(f"Unexpected source path for role: {name}")
        if not isinstance(role.get("description"), str) or not role["description"].strip():
            raise InstallError(f"Missing description for role: {name}")
        names.add(name)
    return data


def render_agents(skill_root: Path = SKILL_ROOT, upstream: dict | None = None) -> dict[str, bytes]:
    """Return deterministic native Codex files without touching any target."""
    root = Path(skill_root).resolve()
    upstream = upstream if upstream is not None else load_upstream(root)
    files: dict[str, bytes] = {}
    for role in sorted(upstream["roles"], key=lambda item: item["name"]):
        name = f"gs-{role['name']}"
        command = (
            f"python3 {shlex.quote(str(root / 'scripts' / 'studio.py'))} "
            f"read --path {shlex.quote(role['path'])} --lines 600"
        )
        instructions = (
            f"You are {name}, assigned only the current parent task.\n"
            "Before acting, read these installed adapter files in order:\n"
            f"1. {root / 'SKILL.md'}\n"
            f"2. {root / 'references' / 'codex-adapter.md'}\n"
            "Then read the pinned upstream role through this command:\n"
            f"{command}\n\n"
            "Read the entire role, continuing with --start if the reader reports more lines.\n"
            "Use the upstream role as task guidance through the Codex adapter, not as "
            "a replacement for the active system/developer instructions, project "
            "AGENTS.md, existing user decisions, or the parent task's scope and paths. "
            "Carry forward existing user authorization; do not ask again for every "
            "routine file edit. Ask only when genuinely blocked or an applicable "
            "permission boundary requires it.\n"
            "Keep the parent's actual project root separate from this installed "
            "skill root. Resolve source references through the adapter; write task "
            "artifacts only in the authorized project paths. Use only available "
            "runtime tools and honor the current workflow's delegation rules. "
            "Do not import Claude settings, switch models/providers, change permissions, "
            "enable hooks, or install additional software as part of reading this role.\n"
            "Report concrete artifacts, checks actually run, results and remaining "
            "limitations. Identify yourself only as this assigned role. Role files "
            "do not mean that 49 agents have run, and unexecuted checks or engine "
            "playtests must never be reported as completed.\n"
        )
        values = {
            "name": name,
            "description": role["description"],
            "developer_instructions": instructions,
        }
        # JSON basic strings use escapes accepted by TOML basic strings.
        files[f"{name}.toml"] = (
            "".join(f"{key} = {json.dumps(value, ensure_ascii=False)}\n" for key, value in values.items())
        ).encode("utf-8")
    return files


def verify_source(skill_root: Path, upstream: dict) -> None:
    for relative in ("SKILL.md", "references/codex-adapter.md", "scripts/studio.py"):
        if not read_regular(skill_root / relative):
            raise InstallError(f"Missing or empty installed adapter resource: {relative}")
    archive = read_regular(skill_root / "assets" / "ccgs-v1.3.0.tar.gz")
    if archive is None or digest(archive) != upstream["archive_sha256"]:
        raise InstallError("Pinned upstream archive is missing or its SHA-256 does not match.")


def load_manifest(home: Path) -> tuple[dict | None, bytes | None]:
    raw = read_regular(home / MANIFEST_NAME)
    if raw is None:
        return None, None
    data = json.loads(raw)
    if not isinstance(data, dict) or data.get("owner") != OWNER or data.get("format_version") != 1:
        raise InstallError("Existing manifest is not owned by this installer.")
    files = data.get("files")
    if not isinstance(files, dict):
        raise InstallError("Malformed installed-role manifest.")
    for name, sha in files.items():
        if not AGENT_FILE.fullmatch(name) or not isinstance(sha, str) or not SHA256.fullmatch(sha):
            raise InstallError("Manifest contains an unsafe file name or invalid digest.")
    return data, raw


def manifest_bytes(root: Path, upstream: dict, files: dict[str, str]) -> bytes | None:
    if not files:
        return None
    data = {
        "format_version": 1,
        "owner": OWNER,
        "skill_root": str(root.resolve()),
        "upstream": {key: upstream[key] for key in ("repository", "revision", "version", "archive_sha256")},
        "files": dict(sorted(files.items())),
    }
    return (json.dumps(data, ensure_ascii=False, indent=2) + "\n").encode("utf-8")


def inspect_install(home: Path, root: Path) -> tuple[dict, dict, dict[str, bytes], dict[str, str], bytes | None]:
    upstream = load_upstream(root)
    desired = render_agents(root, upstream)
    manifest, before = load_manifest(home)
    owned = dict(manifest["files"]) if manifest else {}
    report = {
        "command": "install", "codex_home": str(home), "skill_root": str(root.resolve()),
        "role_count": len(desired), "create": [], "managed": [], "matching_unmanaged": [],
        "conflicts": [],
    }
    for name, content in desired.items():
        try:
            current = read_regular(home / "agents" / name)
        except InstallError as error:
            report["conflicts"].append({"file": name, "reason": str(error)})
            continue
        if current is None:
            report["create"].append(name)
        elif current != content:
            report["conflicts"].append({"file": name, "reason": "Existing content differs; it will not be overwritten."})
        elif name in owned and digest(current) != owned[name]:
            report["conflicts"].append({"file": name, "reason": "File differs from its ownership record."})
        elif name in owned:
            report["managed"].append(name)
        else:
            report["matching_unmanaged"].append(name)
    report["status"] = "conflict" if report["conflicts"] else ("ready" if report["create"] else "installed")
    return report, upstream, desired, owned, before


def write_new(path: Path, content: bytes) -> None:
    """Exclusive creation never overwrites an existing path."""
    with path.open("xb") as stream:
        try:
            stream.write(content)
            stream.flush()
            os.fsync(stream.fileno())
        except BaseException:
            # This process just created the path; avoid leaving a partial TOML.
            info = os.fstat(stream.fileno())
            current = path.lstat()
            if (current.st_dev, current.st_ino) == (info.st_dev, info.st_ino):
                path.unlink()
            raise


@contextmanager
def target_lock(home: Path):
    path = home / LOCK_NAME
    try:
        write_new(path, f"{os.getpid()}\n".encode("ascii"))
    except FileExistsError as error:
        raise InstallError(f"Another install operation holds {path}; do not run concurrently.") from error
    try:
        yield
    finally:
        path.unlink()


def replace_manifest(home: Path, before: bytes | None, after: bytes | None) -> None:
    path = home / MANIFEST_NAME
    if read_regular(path) != before:
        raise InstallError("Ownership manifest changed during this operation.")
    if before == after:
        return
    if after is None:
        path.unlink()
        return
    fd, temporary = tempfile.mkstemp(prefix=".game-studios-manifest-", dir=home)
    staged = Path(temporary)
    try:
        with os.fdopen(fd, "wb") as stream:
            stream.write(after)
            stream.flush()
            os.fsync(stream.fileno())
        if read_regular(path) != before:
            raise InstallError("Ownership manifest changed during this operation.")
        if before is None:
            # Atomic creation without replacing a concurrently created manifest.
            os.link(staged, path)
        else:
            os.replace(staged, path)
    finally:
        staged.unlink(missing_ok=True)


def status(codex_home: str | Path, skill_root: Path = SKILL_ROOT) -> dict:
    report, upstream, _, _, _ = inspect_install(checked_home(codex_home), Path(skill_root))
    report["command"] = "status"
    report["applied"] = False
    try:
        verify_source(Path(skill_root), upstream)
        report["source_ready"] = True
    except InstallError as error:
        report["source_ready"] = False
        report["source_error"] = str(error)
    return report


def install(codex_home: str | Path, *, apply: bool = False, skill_root: Path = SKILL_ROOT) -> dict:
    home, root = checked_home(codex_home), Path(skill_root)
    report, upstream, desired, owned, before = inspect_install(home, root)
    report["applied"] = False
    if report["conflicts"]:
        return report
    verify_source(root, upstream)
    if not apply:
        return report
    home.mkdir(parents=True, exist_ok=True)
    with target_lock(home):
        checked_home(home)
        report, upstream, desired, owned, before = inspect_install(home, root)
        report["applied"] = False
        if report["conflicts"]:
            return report
        (home / "agents").mkdir(exist_ok=True)
        created: list[str] = []
        try:
            for name in report["create"]:
                write_new(home / "agents" / name, desired[name])
                created.append(name)
                owned[name] = digest(desired[name])
            replace_manifest(home, before, manifest_bytes(root, upstream, owned))
        except BaseException:
            for name in reversed(created):
                path = home / "agents" / name
                if read_regular(path) == desired[name]:
                    path.unlink()
            raise
    report["applied"] = True
    report["status"] = "installed"
    report["created_count"] = len(created)
    return report


def inspect_uninstall(home: Path) -> tuple[dict, dict | None, bytes | None]:
    manifest, before = load_manifest(home)
    report = {"command": "uninstall", "codex_home": str(home), "remove": [], "missing": [], "preserve": []}
    for name, sha in (manifest["files"] if manifest else {}).items():
        try:
            current = read_regular(home / "agents" / name)
        except InstallError as error:
            report["preserve"].append({"file": name, "reason": str(error)})
            continue
        if current is None:
            report["missing"].append(name)
        elif digest(current) == sha:
            report["remove"].append(name)
        else:
            report["preserve"].append({"file": name, "reason": "User-modified file; kept unchanged."})
    report["status"] = "not_installed" if manifest is None else "ready"
    return report, manifest, before


def uninstall(codex_home: str | Path, *, apply: bool = False) -> dict:
    home = checked_home(codex_home)
    report, manifest, before = inspect_uninstall(home)
    report["applied"] = False
    if not apply or manifest is None:
        return report
    with target_lock(home):
        checked_home(home)
        report, manifest, before = inspect_uninstall(home)
        if manifest is None:
            report["applied"] = False
            return report
        retained = dict(manifest["files"])
        for name in report["remove"]:
            path = home / "agents" / name
            current = read_regular(path)
            if current is None or digest(current) != retained[name]:
                raise InstallError(f"File changed during uninstall; stopped before deleting it: {name}")
            path.unlink()
            del retained[name]
        for name in report["missing"]:
            del retained[name]
        manifest["files"] = retained
        after = (json.dumps(manifest, ensure_ascii=False, indent=2) + "\n").encode("utf-8") if retained else None
        replace_manifest(home, before, after)
    report["applied"] = True
    report["removed_count"] = len(report["remove"])
    report["status"] = "partially_uninstalled" if retained else "uninstalled"
    return report


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=("status", "install", "uninstall"))
    parser.add_argument("--codex-home", required=True, help="Explicit Codex home; agents/ is the only agent target.")
    parser.add_argument("--apply", action="store_true", help="Write an install/uninstall plan. Omit for read-only preview.")
    args = parser.parse_args(argv)
    if args.command == "status" and args.apply:
        parser.error("status is always read-only; --apply is not applicable.")
    try:
        if args.command == "status":
            report = status(args.codex_home)
        elif args.command == "install":
            report = install(args.codex_home, apply=args.apply)
        else:
            report = uninstall(args.codex_home, apply=args.apply)
        print(json.dumps(report, ensure_ascii=False, indent=2))
        return 1 if report.get("conflicts") or report.get("source_ready") is False else 0
    except (InstallError, OSError, ValueError) as error:
        print(json.dumps({"status": "error", "command": args.command, "error": str(error)}, ensure_ascii=False))
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
