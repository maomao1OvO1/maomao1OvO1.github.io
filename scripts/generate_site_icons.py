#!/usr/bin/env python3
"""Generate the 2026-12-29 self-drawn purple star site icon set.

Design source: the four-point star + sparkle motif in site-shell.js logoSvg and
the purple rounded clay tile (.mm-brand-mark).  Pure Pillow drawing, no AI /
external images / emoji.  Outputs root icon files used by favicon, Apple touch
icon, PWA manifest and the homepage avatar.
"""
from PIL import Image, ImageDraw, ImageFilter, ImageChops
import math, os
from functools import lru_cache

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
S = 2048  # supersampled master canvas

def lerp(a, b, t):
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(len(a)))

def star_points(cx, cy, R, n=4, steps=96, pinch=1.0):
    """Astroid-like four-point sparkle (concave sides), optionally pinched."""
    pts = []
    for i in range(steps * n):
        t = 2 * math.pi * i / (steps * n)
        # exponent 3 gives classical 4-point astroid; slightly softer with 2.7
        e = 2.7
        x = math.copysign(abs(math.cos(t)) ** e, math.cos(t)) * R
        y = math.copysign(abs(math.sin(t)) ** e, math.sin(t)) * R
        pts.append((cx + x, cy + y))
    return pts

def rounded_mask(size, radius):
    m = Image.new("L", (size, size), 0)
    d = ImageDraw.Draw(m)
    d.rounded_rectangle((0, 0, size - 1, size - 1), radius=radius, fill=255)
    return m

@lru_cache(maxsize=4)
def make_master(maskable=False):
    # --- purple gradient tile with subtle radial glow ---
    # Gradient computed at 256x256 then upscaled (fast; smooth enough for a soft gradient).
    GS = 256
    small = Image.new("RGB", (GS, GS), (0, 0, 0))
    px = small.load()
    c1 = (139, 112, 242)   # top-left periwinkle
    c2 = (88, 54, 184)     # mid violet
    c3 = (42, 22, 92)      # bottom-right deep plum
    for y in range(GS):
        fy = y / (GS - 1)
        for x in range(GS):
            fx = x / (GS - 1)
            t = min(1.0, max(0.0, (fx * 0.55 + fy * 0.75)))
            if t < 0.55:
                col = lerp(c1, c2, t / 0.55)
            else:
                col = lerp(c2, c3, (t - 0.55) / 0.45)
            px[x, y] = col
    bg = small.resize((S, S), Image.BICUBIC).convert("RGB")
    # radial soft highlight upper-left
    glow = Image.new("L", (S, S), 0)
    gd = ImageDraw.Draw(glow)
    gd.ellipse((S * 0.08, S * 0.02, S * 0.82, S * 0.76), fill=100)
    glow = glow.filter(ImageFilter.GaussianBlur(S * 0.12))
    hi = Image.new("RGB", (S, S), (196, 176, 255))
    bg = Image.composite(hi, bg, glow.point(lambda v: int(v * 0.30)))
    # deep vignette bottom-right
    vig = Image.new("L", (S, S), 0)
    vd = ImageDraw.Draw(vig)
    vd.ellipse((S * 0.42, S * 0.42, S * 1.22, S * 1.22), fill=150)
    vig = vig.filter(ImageFilter.GaussianBlur(S * 0.16))
    dark = Image.new("RGB", (S, S), (24, 11, 56))
    bg = Image.composite(dark, bg, vig.point(lambda v: int(v * 0.38)))

    # --- soft cream glow behind the main star ---
    glow2 = Image.new("L", (S, S), 0)
    d2 = ImageDraw.Draw(glow2)
    cx = cy = S / 2
    mainR = S * (0.285 if maskable else 0.315)
    d2.ellipse((cx - mainR * 1.18, cy - mainR * 1.18, cx + mainR * 1.18, cy + mainR * 1.18), fill=115)
    glow2 = glow2.filter(ImageFilter.GaussianBlur(S * 0.055))
    cream = Image.new("RGB", (S, S), (255, 242, 205))
    bg = Image.composite(cream, bg, glow2.point(lambda v: int(v * 0.34)))

    img = bg.convert("RGBA")
    dr = ImageDraw.Draw(img)

    # --- main four-point cream star (centered, upright, same motif as logoSvg) ---
    # offset shadow
    shadow = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow)
    sd.polygon(star_points(cx + S * 0.012, cy + S * 0.022, mainR), fill=(17, 7, 45, 130))
    shadow = shadow.filter(ImageFilter.GaussianBlur(S * 0.022))
    img = Image.alpha_composite(img, shadow)
    dr = ImageDraw.Draw(img)
    # body + inner highlight
    dr.polygon(star_points(cx, cy, mainR), fill=(255, 250, 236, 255))
    dr.polygon(star_points(cx - S * 0.006, cy - S * 0.008, mainR * 0.72), fill=(255, 246, 222, 255))
    dr.polygon(star_points(cx - S * 0.010, cy - S * 0.014, mainR * 0.38), fill=(255, 255, 250, 255))
    # tiny warm specular dot
    dr.ellipse((cx - mainR * 0.10, cy - mainR * 0.26, cx + mainR * 0.02, cy - mainR * 0.14), fill=(255, 255, 255, 150))

    # --- sparkles: cream/gold + teal accents, restrained ---
    def spark(cx2, cy2, r, fill, alpha=255):
        layer = Image.new("RGBA", (S, S), (0, 0, 0, 0))
        ld = ImageDraw.Draw(layer)
        ld.polygon(star_points(cx2, cy2, r), fill=fill + (alpha,))
        return Image.alpha_composite(img, layer)
    # top-right sparkle (soft gold) + faint halo
    img = Image.alpha_composite(img, spark(S * 0.735, S * 0.235, S * 0.055, (255, 225, 150), 235))
    img = Image.alpha_composite(img, spark(S * 0.735, S * 0.235, S * 0.027, (255, 249, 228), 255))
    # bottom-left sparkle (mint teal)
    img = Image.alpha_composite(img, spark(S * 0.245, S * 0.755, S * 0.044, (135, 239, 218), 225))
    img = Image.alpha_composite(img, spark(S * 0.245, S * 0.755, S * 0.020, (232, 255, 250), 250))
    # tiny stars / dust
    img = Image.alpha_composite(img, spark(S * 0.805, S * 0.785, S * 0.020, (255, 216, 141), 220))
    img = Image.alpha_composite(img, spark(S * 0.190, S * 0.280, S * 0.016, (255, 242, 205), 205))
    dr = ImageDraw.Draw(img)
    for (fx, fy, rr, col, al) in [
        (0.84, 0.20, 0.006, (255, 246, 220), 200),
        (0.16, 0.66, 0.005, (150, 240, 225), 190),
        (0.30, 0.16, 0.004, (255, 240, 205), 180),
        (0.70, 0.86, 0.004, (190, 170, 255), 190),
        (0.88, 0.58, 0.003, (255, 230, 170), 170),
    ]:
        x, y = S * fx, S * fy
        r = S * rr
        dr.ellipse((x - r, y - r, x + r, y + r), fill=col + (al,))

    # subtle inner edge highlight (clay tile)
    if not maskable:
        # keep tile; apply rounded mask at end
        pass
    else:
        # gentle inner rim for full-bleed maskable icon (no transparent corners)
        rim = Image.new("RGBA", (S, S), (0, 0, 0, 0))
        rd = ImageDraw.Draw(rim)
        rd.rounded_rectangle((S * 0.055, S * 0.055, S * 0.945, S * 0.945), radius=S * 0.16, outline=(255, 255, 255, 30), width=max(2, S // 170))
        img = Image.alpha_composite(img, rim)
    return img

def make_icon(size, maskable=False, radius_ratio=0.235, favicon=False):
    master = make_master(maskable=maskable)
    # slightly stronger luminous center at very small sizes for legibility
    out = master.resize((size, size), Image.LANCZOS)
    if not maskable:
        mask = rounded_mask(size, int(size * radius_ratio))
        alpha = ImageChops.multiply(out.getchannel("A"), mask)
        out.putalpha(alpha)
    return out

def main():
    files = []
    master = make_master(maskable=False)
    master.resize((1024, 1024), Image.LANCZOS).save(os.path.join(ROOT, "icon-1024.png"), optimize=True); files.append("icon-1024.png")
    for name, size in [("icon.png", 192), ("icon-192.png", 192), ("icon-512.png", 512),
                       ("favicon-64x64.png", 64), ("favicon-48x48.png", 48), ("favicon-32x32.png", 32)]:
        im = make_icon(size)
        im.save(os.path.join(ROOT, name), optimize=True); files.append(name)
    # Apple touch icon: 180x180, opaque square (iOS rounds it itself)
    at = make_icon(180, maskable=True)
    rgb = Image.new("RGB", (180, 180), (60, 36, 130)); rgb.paste(at.convert("RGB"))
    rgb.save(os.path.join(ROOT, "apple-touch-icon.png"), optimize=True); files.append("apple-touch-icon.png")
    for name, size in [("icon-maskable-192.png", 192), ("icon-maskable-512.png", 512)]:
        im = make_icon(size, maskable=True).convert("RGB")
        im.save(os.path.join(ROOT, name), optimize=True); files.append(name)
    # multi-size favicon.ico (16/32/48): Pillow resizes from a single 48px canvas when sizes are given.
    ico_base = make_icon(48).convert("RGBA")
    ico_base.save(os.path.join(ROOT, "favicon.ico"), format="ICO", sizes=[(16, 16), (32, 32), (48, 48)])
    files.append("favicon.ico")
    print("generated:", ", ".join(files))
    for n in files:
        p = os.path.join(ROOT, n)
        im = Image.open(p)
        print(f"  {n}: {im.size} {im.mode} {os.path.getsize(p)} bytes")

if __name__ == "__main__":
    main()
