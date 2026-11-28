"""Prepare a tested, history-free FORGE source tree and ZIP from a reviewed manifest."""
import argparse
import hashlib
import json
from pathlib import Path, PurePosixPath
import re
import shutil
import subprocess
import tempfile
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parents[1]
CONFIG = ROOT / "release"
PRIVATE_DIRS = {".git", ".local", "node_modules", "canvas", "outputs", "sandbox", "generated", "__pycache__", "releases"}

def safe_relative(name):
    path = PurePosixPath(name)
    if path.is_absolute() or ".." in path.parts or not path.parts or PRIVATE_DIRS.intersection(path.parts):
        raise ValueError(f"Unsafe release path: {name}")
    return Path(*path.parts)

def build(destination):
    destination = destination.absolute()
    archive = destination.parent / (destination.name + ".zip")
    destination.parent.mkdir(parents=True, exist_ok=True)
    if destination.exists() or archive.exists():
        raise SystemExit("Choose a new folder and ZIP name to preserve earlier releases.")
    with tempfile.TemporaryDirectory(dir=destination.parent) as temp:
        stage = Path(temp) / "FORGE"
        stage.mkdir()
        for entry in (CONFIG / "source-files.txt").read_text().splitlines():
            if not entry or entry.startswith("#"):
                continue
            source, _, output = entry.partition(" -> ")
            source = ROOT / safe_relative(source)
            target = stage / safe_relative(output or entry)
            if source.resolve() != source or not source.is_file() or target.exists():
                raise ValueError(f"Invalid or duplicate manifest entry: {entry}")
            target.parent.mkdir(parents=True, exist_ok=True)
            if source == ROOT / "integrations/forge-board/workspace.css":
                css = source.read_text(encoding="utf-8")
                target.write_text(re.sub(r"/\* workspace-local:start \*/.*?/\* workspace-local:end \*/\n?", "", css, flags=re.S), encoding="utf-8")
            else:
                shutil.copy2(source, target)
        # npm publication is separate from open source distribution.
        tests = sorted(str(p.relative_to(stage)) for p in (stage / "tests").glob("*.test.mjs"))
        if not tests:
            raise RuntimeError("No tests in release")
        subprocess.run(["node", "--test", *tests], cwd=stage, check=True)
        subprocess.run(["node", "apps/web/build-standalone.mjs"], cwd=stage, check=True)
        files = sorted(p for p in stage.rglob("*") if p.is_file())
        checksums = []
        for file in files:
            name = file.relative_to(stage)
            safe_relative(name.as_posix())
            checksums.append(f"{hashlib.sha256(file.read_bytes()).hexdigest()}  {name.as_posix()}")
        manifest = stage / "SHA256SUMS"
        manifest.write_text("\n".join(checksums)+"\n")
        packed = Path(temp) / "source.zip"
        with ZipFile(packed, "w", ZIP_DEFLATED) as z:
            for file in files+[manifest]:
                z.write(file, "FORGE/"+file.relative_to(stage).as_posix())
        with ZipFile(packed) as z:
            if z.testzip():
                raise RuntimeError("ZIP verification failed")
        stage.rename(destination)
        packed.rename(archive)
        print(json.dumps({"source":str(destination),"archive":str(archive),"files":len(files)+1}, ensure_ascii=False))

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination",type=Path)
    build(parser.parse_args().destination)
