#!/usr/bin/env python3
"""Generate PurrCursor RGBA PNG, ICO, and macOS ICNS icons without external deps."""
import math
import os
import struct
import subprocess
import zlib

OUT_DIR = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
    "apps",
    "desktop",
    "src-tauri",
    "icons",
)
os.makedirs(OUT_DIR, exist_ok=True)


def write_png(path: str, width: int, height: int, pixels: bytes) -> None:
    def chunk(tag: bytes, data: bytes) -> bytes:
        return (
            struct.pack(">I", len(data))
            + tag
            + data
            + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    raw = bytearray()
    stride = width * 4
    for y in range(height):
        raw.append(0)
        raw.extend(pixels[y * stride : (y + 1) * stride])

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(bytes(raw), 9)) + chunk(b"IEND", b"")
    with open(path, "wb") as f:
        f.write(png)


def point_in_triangle(px, py, ax, ay, bx, by, cx, cy) -> bool:
    v0x, v0y = cx - ax, cy - ay
    v1x, v1y = bx - ax, by - ay
    v2x, v2y = px - ax, py - ay
    dot00 = v0x * v0x + v0y * v0y
    dot01 = v0x * v1x + v0y * v1y
    dot02 = v0x * v2x + v0y * v2y
    dot11 = v1x * v1x + v1y * v1y
    dot12 = v1x * v2x + v1y * v2y
    denom = dot00 * dot11 - dot01 * dot01
    if denom == 0:
        return False
    inv = 1.0 / denom
    u = (dot11 * dot02 - dot01 * dot12) * inv
    v = (dot00 * dot12 - dot01 * dot02) * inv
    return u >= 0 and v >= 0 and (u + v) <= 1


def rounded_rect_sdf(px, py, cx, cy, hw, hh, r) -> float:
    dx = abs(px - cx) - (hw - r)
    dy = abs(py - cy) - (hh - r)
    return math.hypot(max(dx, 0.0), max(dy, 0.0)) + min(max(dx, dy), 0.0) - r


def render_app_icon(size: int, monochrome: bool = False) -> bytes:
    buf = bytearray(size * size * 4)
    # 2x2 supersampling for crisp anti-aliased edges
    samples = ((0.25, 0.25), (0.75, 0.25), (0.25, 0.75), (0.75, 0.75))

    for y in range(size):
        for x in range(size):
            r_acc = g_acc = b_acc = a_acc = 0.0
            for sx, sy in samples:
                nx = (x + sx) / size
                ny = (y + sy) / size

                if monochrome:
                    # Solid black cat silhouette on transparent background (macOS template icon)
                    head_d = ((nx - 0.5) / 0.34) ** 2 + ((ny - 0.58) / 0.29) ** 2
                    left_ear = point_in_triangle(nx, ny, 0.19, 0.52, 0.16, 0.14, 0.44, 0.35)
                    right_ear = point_in_triangle(nx, ny, 0.81, 0.52, 0.84, 0.14, 0.56, 0.35)
                    eye_l = math.hypot(nx - 0.38, ny - 0.57) < 0.075
                    eye_r = math.hypot(nx - 0.62, ny - 0.57) < 0.075
                    if (head_d <= 1.0 or left_ear or right_ear) and not (eye_l or eye_r):
                        r_acc += 20
                        g_acc += 20
                        b_acc += 22
                        a_acc += 255
                else:
                    # Rounded square warm off-white badge
                    bg_d = rounded_rect_sdf(nx, ny, 0.5, 0.5, 0.46, 0.46, 0.22)
                    if bg_d <= 0:
                        # Subtle vertical gradient
                        t = ny
                        bg_r = int(248 - t * 14)
                        bg_g = int(247 - t * 15)
                        bg_b = int(242 - t * 16)
                        col = (bg_r, bg_g, bg_b, 255)

                        # Cat silhouette
                        head_d = ((nx - 0.5) / 0.29) ** 2 + ((ny - 0.57) / 0.24) ** 2
                        left_ear = point_in_triangle(nx, ny, 0.23, 0.50, 0.21, 0.21, 0.43, 0.37)
                        right_ear = point_in_triangle(nx, ny, 0.77, 0.50, 0.79, 0.21, 0.57, 0.37)
                        if head_d <= 1.0 or left_ear or right_ear:
                            col = (17, 17, 20, 255)
                            # Golden amber eyes
                            for ex in (0.39, 0.61):
                                ed = math.hypot(nx - ex, ny - 0.56)
                                if ed < 0.068:
                                    col = (233, 181, 58, 255)
                                    # Pupil
                                    pd = math.hypot((nx - (ex + 0.008)) / 0.028, (ny - 0.56) / 0.04)
                                    if pd < 1.0:
                                        col = (10, 10, 12, 255)
                                    # Specular dot
                                    if math.hypot(nx - (ex + 0.018), ny - 0.542) < 0.014:
                                        col = (255, 255, 255, 255)
                            # Tiny pink nose
                            if math.hypot(nx - 0.5, ny - 0.65) < 0.022:
                                col = (224, 134, 148, 255)
                        r_acc += col[0]
                        g_acc += col[1]
                        b_acc += col[2]
                        a_acc += col[3]

            idx = (y * size + x) * 4
            buf[idx] = int(r_acc / 4)
            buf[idx + 1] = int(g_acc / 4)
            buf[idx + 2] = int(b_acc / 4)
            buf[idx + 3] = int(a_acc / 4)

    return bytes(buf)


def write_ico(path: str, png_bytes_list: list[tuple[int, bytes]]) -> None:
    count = len(png_bytes_list)
    header = struct.pack("<HHH", 0, 1, count)
    offset = 6 + count * 16
    entries = bytearray()
    data = bytearray()
    for size, blob in png_bytes_list:
        w = 0 if size >= 256 else size
        h = 0 if size >= 256 else size
        entries.extend(struct.pack("<BBBBHHII", w, h, 0, 0, 1, 32, len(blob), offset))
        data.extend(blob)
        offset += len(blob)
    with open(path, "wb") as f:
        f.write(header + bytes(entries) + bytes(data))


def main() -> None:
    sizes = [16, 32, 48, 64, 128, 256, 512]
    rendered = {}
    for s in sizes:
        px = render_app_icon(s, monochrome=False)
        p = os.path.join(OUT_DIR, f"_tmp_{s}.png")
        write_png(p, s, s, px)
        with open(p, "rb") as f:
            rendered[s] = f.read()

    # Standard Tauri icon files
    for src, dst in [
        (32, "32x32.png"),
        (128, "128x128.png"),
        (256, "128x128@2x.png"),
        (512, "icon.png"),
    ]:
        with open(os.path.join(OUT_DIR, dst), "wb") as f:
            f.write(rendered[src])

    # Monochrome tray icon (32x32 @2x crisp)
    write_png(os.path.join(OUT_DIR, "tray.png"), 44, 44, render_app_icon(44, monochrome=True))

    # Windows ICO
    write_ico(
        os.path.join(OUT_DIR, "icon.ico"),
        [(16, rendered[16]), (32, rendered[32]), (48, rendered[48]), (256, rendered[256])],
    )

    # macOS ICNS via iconutil if available
    iconset = os.path.join(OUT_DIR, "PurrCursor.iconset")
    os.makedirs(iconset, exist_ok=True)
    mapping = [
        (16, "icon_16x16.png"),
        (32, "icon_16x16@2x.png"),
        (32, "icon_32x32.png"),
        (64, "icon_32x32@2x.png"),
        (128, "icon_128x128.png"),
        (256, "icon_128x128@2x.png"),
        (256, "icon_256x256.png"),
        (512, "icon_256x256@2x.png"),
        (512, "icon_512x512.png"),
    ]
    for s, name in mapping:
        with open(os.path.join(iconset, name), "wb") as f:
            f.write(rendered[s])

    if subprocess.call(["which", "iconutil"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL) == 0:
        subprocess.check_call(
            ["iconutil", "-c", "icns", iconset, "-o", os.path.join(OUT_DIR, "icon.icns")]
        )

    # Clean up temp files
    for s in sizes:
        os.remove(os.path.join(OUT_DIR, f"_tmp_{s}.png"))
    for name in os.listdir(iconset):
        os.remove(os.path.join(iconset, name))
    os.rmdir(iconset)
    print(f"Generated icons in {OUT_DIR}")


if __name__ == "__main__":
    main()
