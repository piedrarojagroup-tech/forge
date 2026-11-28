"""Read each selected workflow through the installed adapter, including its last page."""

import json
from pathlib import Path
import subprocess
import sys
import tarfile


def read_workflows(skill_root, names):
    manifest_path = skill_root / "assets" / "upstream.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    archive_path = manifest_path.parent / manifest["archive"]
    if not archive_path.is_file():
        candidates = list(skill_root.rglob(archive_path.name))
        if len(candidates) != 1:
            raise FileNotFoundError(f"Cannot locate a unique {archive_path.name} in {skill_root}")
        archive_path = candidates[0]
    workflows = {entry["name"]: entry["path"] for entry in manifest["workflows"]}
    reader = skill_root / "scripts" / "studio.py"
    sources = []
    with tarfile.open(archive_path, "r:gz") as archive:
        files = [entry for entry in archive.getmembers() if entry.isfile()]
        for name in names:
            relative = workflows[name]
            matches = [entry for entry in files if entry.name == relative or entry.name.endswith("/" + relative)]
            if len(matches) != 1:
                raise ValueError(f"Expected one archived source for {name}, found {len(matches)}")
            with archive.extractfile(matches[0]) as source:
                line_count = len(source.read().decode("utf-8").splitlines())
            if not line_count:
                raise ValueError(f"Empty archived workflow: {name}")
            pages = []
            for start in range(1, line_count + 1, 160):
                result = subprocess.run(
                    [sys.executable, str(reader), "read", "--workflow", name,
                     "--start", str(start), "--lines", "160"],
                    check=True, stdout=subprocess.PIPE, text=True, encoding="utf-8",
                )
                if not result.stdout.strip():
                    raise ValueError(f"Empty reader output for {name} at line {start}")
                pages.append(result.stdout if result.stdout.endswith("\n") else result.stdout + "\n")
            sources.append({"name": name, "instructions": "".join(pages), "reader": str(reader),
                            "lineCount": line_count, "pagesRead": len(pages)})
    return sources


if __name__ == "__main__":
    try:
        print(json.dumps(read_workflows(Path(sys.argv[1]), sys.argv[2:]), ensure_ascii=False))
    except (OSError, ValueError, KeyError, tarfile.TarError, subprocess.CalledProcessError) as error:
        sys.exit(str(error))
