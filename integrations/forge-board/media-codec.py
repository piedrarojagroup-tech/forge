"""Inspect original Photoshop headers/layers and build RGB 8-bit layered working files."""
import json
import mmap
import struct
import sys
from pathlib import Path

from PIL import Image, ImageOps

MAX_PIXELS = 24_000_000
MAX_CHANNEL_BYTES = 320 * 1024 * 1024
RASTER_TYPES = {"PNG": "image/png", "JPEG": "image/jpeg", "WEBP": "image/webp"}
PSD_MODES = {0: "Bitmap", 1: "Grayscale", 2: "Indexed", 3: "RGB", 4: "CMYK",
             7: "Multichannel", 8: "Duotone", 9: "Lab"}
ADJUSTMENTS = {b"brit", b"levl", b"curv", b"expA", b"vibA", b"hue2", b"hue ",
               b"blnc", b"blwh", b"phfl", b"mixr", b"clrL", b"nvrt", b"post",
               b"thrs", b"grdm", b"selc"}
def pack(fmt, *values):
    return struct.pack(">" + fmt, *values)


class Reader:
    def __init__(self, data, pos, end):
        self.data, self.pos, self.end = data, pos, end

    def section(self, size):
        if size < 0 or self.pos + size > self.end:
            raise ValueError("PSD 区块长度无效。")
        start = self.pos
        self.pos += size
        return Reader(self.data, start, self.pos)

    def take(self, size):
        section = self.section(size)
        return self.data[section.pos:section.end]

    def values(self, fmt):
        return struct.unpack(">" + fmt, self.take(struct.calcsize(">" + fmt)))

    def size(self):
        return self.values("I")[0]


def blocks(reader):
    # Adobe global additional blocks can be 4-byte aligned; layer blocks use
    # even alignment. Skip the remaining alignment bytes before the next tag.
    while reader.end - reader.pos >= 12:
        for _ in range(3):
            if reader.data[reader.pos:reader.pos + 1] != b"\0":
                break
            reader.pos += 1
        if reader.end - reader.pos < 12:
            break
        if reader.take(4) not in (b"8BIM", b"8B64"):
            raise ValueError("无法识别 PSD 图层附加区块。")
        tag = reader.take(4)
        payload = reader.section(reader.size())
        yield tag, payload


def layer_info(reader):
    if reader.end == reader.pos:
        return []
    count = abs(reader.values("h")[0])
    if count > 8192:
        raise ValueError("PSD 图层过多。")
    layers = []
    for _ in range(count):
        top, left, bottom, right, channels = reader.values("4iH")
        reader.section(channels * 6)
        if reader.take(4) != b"8BIM":
            raise ValueError("PSD 图层混合信息无效。")
        blend = reader.take(4).decode("ascii", "replace")
        opacity, _, flags, _ = reader.values("4B")
        extra = reader.section(reader.size())
        mask_size = extra.size()
        extra.section(mask_size)
        extra.section(extra.size())  # blending ranges
        length = extra.values("B")[0]
        name = extra.take(length).decode("mac_roman")
        extra.section((-length - 1) % 4)
        kind, divider = "pixel", 0
        for tag, payload in blocks(extra):
            if tag == b"luni":
                units = payload.size()
                if units > 32768:
                    raise ValueError("PSD 图层名称过长。")
                name = payload.take(units * 2).decode("utf-16-be", "replace").rstrip("\0")
            elif tag in (b"lsct", b"lsdk"):
                divider = payload.size()
                kind = "group"
            elif tag in (b"TySh", b"tySh"):
                kind = "text"
            elif tag in (b"SoLd", b"SoLE", b"PlLd", b"plLd"):
                kind = "smart-object"
            elif tag in ADJUSTMENTS:
                kind = "adjustment"
            elif tag in (b"GdFl", b"PtFl", b"SoCo", b"vmsk", b"vsms") and kind == "pixel":
                kind = "shape"
        layers.append(dict(name=name, visible=not bool(flags & 2), opacity=opacity, blend=blend,
                           kind=kind, bounds=[left, top, right, bottom], hasMask=bool(mask_size),
                           divider=divider))
    top_down, parents = [], []
    for layer in reversed(layers):
        divider = layer.pop("divider")
        if divider == 3:
            if parents:
                parents.pop()
            continue
        layer["groupPath"] = list(parents)
        top_down.append(layer)
        if divider in (1, 2):
            parents.append(layer["name"])
    return top_down


def psd_info(path):
    with open(path, "rb") as f, mmap.mmap(f.fileno(), 0, access=mmap.ACCESS_READ) as data:
        r = Reader(data, 0, len(data))
        if r.take(4) != b"8BPS" or r.values("H")[0] != 1:
            raise ValueError("请使用标准 PSD 文件（版本 1）。")
        r.section(6)
        channels, h, w, depth, mode = r.values("HIIHH")
        if not (1 <= channels <= 56 and 1 <= w <= 30000 and 1 <= h <= 30000 and depth in {1,8,16,32}):
            raise ValueError("PSD 尺寸、通道或位深无效。")
        r.section(r.size())
        r.section(r.size())
        masks = r.section(r.size())
        layers, warnings = [], []
        if masks.end != masks.pos:
            try:
                layers = layer_info(masks.section(masks.size()))
                if masks.end - masks.pos >= 4:
                    masks.section(masks.size())
                    for tag, payload in blocks(masks):
                        if (depth, tag) in ((16, b"Lr16"), (32, b"Lr32"), (8, b"Layr")):
                            layers = layer_info(payload)
            except (ValueError, struct.error):
                warnings.append("部分图层结构无法读取；可下载原 PSD 继续编辑。")
        if r.end - r.pos < 2:
            raise ValueError("PSD 缺少合成图数据。")
        return dict(kind="psd", format="PSD", mime="image/vnd.adobe.photoshop", width=w, height=h,
                    mode=PSD_MODES.get(mode, str(mode)), depth=depth, layerCount=len(layers),
                    layers=layers, warnings=warnings, preview=False)


def raster(path):
    with Image.open(path) as source:
        if source.format not in RASTER_TYPES:
            raise ValueError("请上传 PNG、JPEG、WebP 或 PSD 文件。")
        w, h = source.size
        if w * h > MAX_PIXELS:
            raise ValueError("此位图超过本地处理上限（2400 万像素）。")
        frame = ImageOps.exif_transpose(source).convert("RGBA")
        return frame, source.format, source.mode


def preview(image, out):
    image.thumbnail((1200, 1000), Image.Resampling.LANCZOS)
    image.save(out, "PNG")


def inspect(path, out=None):
    with open(path, "rb") as f:
        is_psd = f.read(4) == b"8BPS"
    if is_psd:
        info = psd_info(path)
        if out:
            try:
                if info["width"] * info["height"] > MAX_PIXELS:
                    raise ValueError("preview too large")
                with Image.open(path) as source:
                    preview(source.convert("RGBA"), out)
                info["preview"] = True
            except (OSError, ValueError, SyntaxError, KeyError, IndexError, Image.DecompressionBombError):
                info["warnings"].append("此 PSD 无可用的合成预览；保留原文件和可读图层信息。")
        return info
    image, fmt, mode = raster(path)
    w, h = image.size
    if out:
        preview(image, out)
    depth = 8
    if fmt == "PNG":
        with open(path, "rb") as stream:
            stream.seek(24)  # IHDR bit depth
            depth = stream.read(1)[0]
    return dict(kind="image", mime=RASTER_TYPES[fmt], format=fmt, width=w, height=h, depth=depth,
                mode=mode, layerCount=0, layers=[], warnings=[], preview=bool(out))


def checked_layers(manifest):
    specifications = manifest["layers"]
    if not isinstance(specifications, list) or not 1 <= len(specifications) <= 64:
        raise ValueError("每次请选择 1 至 64 张位图。")
    entries, total = [], 0
    for spec in specifications:
        path = spec["path"]
        image, _, _ = raster(path)
        x, y = int(spec.get("x", 0)), int(spec.get("y", 0))
        if min(x, y) < 0:
            raise ValueError("图层位置必须在画布内。")
        total += image.width * image.height * 4
        if total > MAX_CHANNEL_BYTES:
            raise ValueError("合成图层超过本地内存上限。")
        entries.append((str(spec.get("name") or Path(path).stem)[:180], image, x, y))
    w = int(manifest.get("width") or max(x + im.width for _, im, x, _ in entries))
    h = int(manifest.get("height") or max(y + im.height for _, im, _, y in entries))
    if w * h > MAX_PIXELS or min(w, h) < 1 or max(w, h) > 30000:
        raise ValueError("PSD 导出画布尺寸超限。")
    if any(x + im.width > w or y + im.height > h for _, im, x, y in entries):
        raise ValueError("图层超出导出画布。")
    if len(entries) == 1:
        entries.append(("修订 / Paintover", Image.new("RGBA", (1, 1)), 0, 0))
    return w, h, entries


def record(name, image, x, y):
    fallback = name.encode("ascii", "replace")[:255]
    pascal = bytes([len(fallback)]) + fallback
    pascal += bytes(-len(pascal) % 4)
    encoded = name.encode("utf-16-be")
    unicode_name = pack("I", len(encoded) // 2) + encoded
    extra = (bytes(8) + pascal + b"8BIMluni" + pack("I", len(unicode_name)) + unicode_name)
    channels = b"".join(pack("hI", c, 2 + image.width * image.height) for c in (0, 1, 2, -1))
    return (pack("4iH", y, x, y + image.height, x + image.width, 4) + channels
            + b"8BIMnorm" + bytes([255, 0, 8, 0]) + pack("I", len(extra)) + extra)


def export(manifest, target):
    w, h, entries = checked_layers(manifest)
    records = b"".join(record(name, im, x, y) for name, im, x, y in entries)
    data_len = 2 + len(records) + sum(4 * (2 + im.width * im.height) for _, im, _, _ in entries)
    padded = data_len + data_len % 2
    composite = Image.new("RGBA", (w, h))
    with open(target, "wb") as out:
        out.write(b"8BPS" + pack("H", 1) + bytes(6) + pack("HIIHH", 4, h, w, 8, 3))
        out.write(bytes(8) + pack("IIh", 4 + padded + 4, padded, -len(entries)) + records)
        for _, im, x, y in entries:
            composite.alpha_composite(im, (x, y))
            for band in "RGBA":
                out.write(bytes(2))
                out.write(im.getchannel(band).tobytes())
        out.write(bytes(data_len % 2 + 4 + 2))
        for band in "RGBA":
            out.write(composite.getchannel(band).tobytes())
    return dict(width=w, height=h, layerCount=len(entries))


if __name__ == "__main__":
    try:
        if sys.argv[1] == "inspect":
            result = inspect(sys.argv[2], sys.argv[3] if len(sys.argv) == 4 else None)
        elif sys.argv[1] == "export":
            result = export(json.load(sys.stdin), sys.argv[2])
        else:
            raise ValueError("unknown codec operation")
        print(json.dumps(result, ensure_ascii=False))
    except Exception as error:
        print(str(error), file=sys.stderr)
        sys.exit(1)
