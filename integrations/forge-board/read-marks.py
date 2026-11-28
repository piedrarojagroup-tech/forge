"""Read saved Open Canvas pencil marks without changing the canvas."""
import argparse
import json
import math
from pathlib import Path
from tempfile import mkdtemp

from PIL import Image, ImageColor, ImageDraw, ImageOps


def read_marks(canvas_path, thread, requested):
    canvas = json.loads(canvas_path.read_text())
    if canvas.get("forgeHandoff", {}).get("boardId") != thread:
        raise ValueError("The saved board does not match this FORGE thread.")
    objects = canvas["objects"]
    marks = [obj for obj in objects if obj.get("type") == "drawing"
             and (not requested or obj["id"] in requested) and len(obj.get("points", [])) >= 2]
    if requested - {mark["id"] for mark in marks}:
        raise ValueError("One or more requested pencil strokes are missing.")
    export_dir = None
    results = []
    for mark in marks:
        row = {"markId": mark["id"], "selected": canvas.get("selection") == mark["id"], "images": []}
        results.append(row)
        points = [(mark["x"] + p["x"], mark["y"] + p["y"]) for p in mark["points"]]
        width = max(p[0] for p in points) - min(p[0] for p in points)
        height = max(p[1] for p in points) - min(p[1] for p in points)
        closed = len(points) >= 4 and math.dist(points[0], points[-1]) <= max(6, math.hypot(width, height) * .18)
        for obj in objects:
            if obj.get("type", "image") != "image" or min(obj["width"], obj["height"]) <= 0:
                continue
            if mark.get("annotationTargetId") and mark["annotationTargetId"] != obj["id"]:
                continue
            scale = min(1.5, 960 / max(obj["width"], obj["height"]))
            size = tuple(max(1, round(obj[k] * scale)) for k in ("width", "height"))
            local = [((x - obj["x"]) * scale, (y - obj["y"]) * scale) for x, y in points]
            stroke = max(1, round(mark.get("strokeWidth", 4) * scale))
            coverage = Image.new("1", size)
            drawing = ImageDraw.Draw(coverage)
            if closed:
                drawing.polygon(local, fill=1)
            drawing.line(local, fill=1, width=stroke)
            bounds = coverage.getbbox()
            if not bounds:
                continue
            candidate = {"objectId": obj["id"], "name": obj.get("name"), "assetKey": obj.get("forgeAssetKey"),
                         "normalizedBounds": [round(v / size[i % 2], 4) for i, v in enumerate(bounds)]}
            row["images"].append(candidate)
            # Use only the corresponding image registered in this board's assets.
            assets = (canvas_path.parent / "assets").resolve()
            src = Path(obj.get("assetPath", "")).resolve()
            if src.parent != assets or not src.is_file():
                candidate["previewUnavailable"] = True
                continue
            with Image.open(src) as source:
                preview = ImageOps.exif_transpose(source).convert("RGB")
            crop = obj.get("crop")
            if crop:
                x = min(.98, max(0, crop["x"]))
                y = min(.98, max(0, crop["y"]))
                r = min(1, x + max(.01, crop["width"]))
                b = min(1, y + max(.01, crop["height"]))
                preview = preview.crop((x*preview.width, y*preview.height, r*preview.width, b*preview.height))
            preview = preview.resize(size, Image.Resampling.LANCZOS)
            try:
                color = ImageColor.getrgb(mark.get("stroke", "#202124"))
            except ValueError:
                color = "#202124"
            ImageDraw.Draw(preview).line(local, fill=color, width=stroke, joint="curve")
            if export_dir is None:
                export_dir = Path(mkdtemp(prefix="forge-canvas-marks-"))
            path = export_dir / f"mark-{len(results)}-image-{len(row['images'])}.png"
            preview.save(path)
            candidate["markedPreview"] = str(path)
    return results


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--canvas", type=Path, required=True)
    parser.add_argument("--thread", required=True)
    parser.add_argument("--drawing", action="append", default=[], help="Read only this drawing ID (repeatable)")
    args = parser.parse_args()
    print(json.dumps(read_marks(args.canvas.resolve(), args.thread, set(args.drawing)), ensure_ascii=False))
