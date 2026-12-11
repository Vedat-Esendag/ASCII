#!/usr/bin/env python3
"""Turn a square image (e.g. an album cover) into a looping, animated ASCII clip.

Look: coloured, light, fine characters on black. Edge-aware glyphs (/ \\ | -)
trace outlines; a light ramp of small glyphs fills tones. Motion is subtle and
loops seamlessly: per-character shimmer, a soft band of light drifting across,
a gentle wave, and a rippling reflection under the cover.

Output: a vertical 1080x1920 frame sequence piped to ffmpeg (MP4), plus an
optional GIF. Needs numpy, Pillow and ffmpeg.

    python3 cover2ascii.py cover.png out.mp4 --title "ALBUM" --subtitle "ARTIST · 2007" --gif out.gif
"""
import argparse
import json
import os
import math
import subprocess
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from motion import Motion  # noqa: E402

FONT = "/usr/share/fonts/truetype/jetbrains-mono/JetBrainsMono-Light.ttf"
FONT_TITLE = "/usr/share/fonts/truetype/jetbrains-mono/JetBrainsMono-ExtraLight.ttf"

# Light, fine tone ramp (dark -> bright). No '=', '~', 'o', '#', '@'.
RAMP = " .·:;!+*"
EDGE = {"h": "-", "v": "|", "d1": "/", "d2": "\\"}
REFL = " .·,'-:"


def build_atlas(chars, font, cw, ch):
    """Alpha masks (n, ch, cw) for each glyph, anti-aliased."""
    masks = []
    for c in chars:
        im = Image.new("L", (cw, ch), 0)
        d = ImageDraw.Draw(im)
        bbox = font.getbbox("M")
        y = (ch - (bbox[3] - bbox[1])) // 2 - bbox[1]
        d.text((0, y), c, fill=255, font=font)
        masks.append(np.asarray(im, np.float32) / 255.0)
    return np.stack(masks)


def bilinear(img, x, y):
    """Sample img (H,W[,C]) at float pixel coords x,y (same shape), clamped."""
    h, w = img.shape[:2]
    x = np.clip(x, 0, w - 1.001)
    y = np.clip(y, 0, h - 1.001)
    x0 = x.astype(int)
    y0 = y.astype(int)
    fx = x - x0
    fy = y - y0
    if img.ndim == 3:
        fx = fx[..., None]
        fy = fy[..., None]
    a = img[y0, x0]
    b = img[y0, x0 + 1]
    c = img[y0 + 1, x0]
    d = img[y0 + 1, x0 + 1]
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("src")
    ap.add_argument("out")
    ap.add_argument("--gif")
    ap.add_argument("--title", default="")
    ap.add_argument("--subtitle", default="")
    ap.add_argument("--seconds", type=float, default=8.0)
    ap.add_argument("--fps", type=int, default=30)
    ap.add_argument("--font-size", type=int, default=13)
    ap.add_argument("--still", help="write one frame PNG here and exit")
    ap.add_argument("--seed", type=int, default=7)
    ap.add_argument("--still-t", type=float, default=0.42)
    ap.add_argument("--glow", type=float, default=0.2)
    ap.add_argument("--motion", help="JSON motion spec (see motion.py)")
    ap.add_argument("--light", type=float, default=0.22, help="drifting light band strength")
    ap.add_argument("--wave", type=float, default=0.45, help="gentle wave amplitude, in cells")
    a = ap.parse_args()

    W, H = 1080, 1920
    font = ImageFont.truetype(FONT, a.font_size)
    cw = int(round(font.getlength("M")))
    chh = int(round(a.font_size * 1.18))
    cols = W // cw
    cover_rows = int(round(W / chh))  # square cover area
    top = 300
    ox = (W - cols * cw) // 2
    refl_rows = (H - top - cover_rows * chh) // chh

    # ---------- source analysis ----------
    S = 600
    spec = {}
    if a.motion:
        with open(a.motion) as fh:
            spec = json.load(fh)
    src = Image.open(a.src).convert("RGB")
    if spec.get("crop"):
        x0, y0, x1, y1 = spec["crop"]
        w0, h0 = src.size
        src = src.crop((int(x0 * w0), int(y0 * h0), int(x1 * w0), int(y1 * h0)))
    src = src.resize((S, S), Image.LANCZOS)
    base = np.asarray(src, np.float32) / 255.0
    motion = Motion(spec.get("effects", []), S, seed=a.seed, fills=spec.get("fill"))
    base_moving = motion.prepare(base)
    blur_r = max(1.0, S / cols * 0.45)
    lum_w = np.array([0.2126, 0.7152, 0.0722], np.float32)

    def blur(arr, r):
        im = Image.fromarray((np.clip(arr, 0, 1) * 255).astype(np.uint8))
        return np.asarray(im.filter(ImageFilter.GaussianBlur(r)), np.float32) / 255.0

    def presence(rgb):
        return 0.55 * (rgb @ lum_w) + 0.45 * rgb.max(-1)

    lum0 = presence(blur(base, blur_r))
    lo, hi = np.percentile(lum0, 1), np.percentile(lum0, 99.5)
    flat = (hi - lo) < 0.06  # near-uniform cover (e.g. a black square)

    def analyze(img):
        """img float (S,S,3), may exceed 1 where lights add. Returns lumn, hsv, gx, gy."""
        rgb = blur(img, blur_r)
        extra = blur(np.clip(img - 1, 0, 1), blur_r)  # light above white
        lum = presence(rgb) + presence(extra)
        if flat:
            lumn = np.clip(0.18 + (lum - lo) * 4, 0, 1)
        else:
            lumn = np.clip((lum - lo) / (hi - lo), 0, 1)
        soft = blur(lumn[..., None].repeat(3, -1), blur_r * 1.6)[..., 0]
        gx = np.zeros_like(soft)
        gy = np.zeros_like(soft)
        gx[:, 1:-1] = soft[:, 2:] - soft[:, :-2]
        gy[1:-1, :] = soft[2:, :] - soft[:-2, :]
        hsv = np.array(Image.fromarray((np.clip(rgb, 0, 1) * 255).astype(np.uint8)).convert("HSV"),
                       np.float32) / 255.0
        return lumn, hsv, gx, gy

    lumn0, _, gx0, gy0 = analyze(base)
    gthr = max(np.percentile(np.hypot(gx0, gy0), 88), 0.02)

    rng = np.random.default_rng(a.seed)
    nf = int(round(a.seconds * a.fps))

    # cell centres in source pixel space
    cx = (np.arange(cols) + 0.5) / cols * S
    cy = (np.arange(cover_rows) + 0.5) / cover_rows * S
    CX, CY = np.meshgrid(cx, cy)
    phase = rng.random((cover_rows, cols))
    sparkle = rng.random((cover_rows, cols))
    ry = np.arange(refl_rows)
    RX, RY = np.meshgrid(cx, ry)
    rphase = rng.random((refl_rows, cols))

    chars = sorted(set(RAMP + "".join(EDGE.values()) + REFL))
    idx_of = {c: i for i, c in enumerate(chars)}
    atlas = build_atlas(chars, font, cw, chh)
    ramp_idx = np.array([idx_of[c] for c in RAMP])
    refl_idx = np.array([idx_of[c] for c in REFL])
    e_h, e_v, e_d1, e_d2 = (idx_of[EDGE[k]] for k in ("h", "v", "d1", "d2"))

    # static title layer
    title_layer = Image.new("RGB", (W, H), (0, 0, 0))
    d = ImageDraw.Draw(title_layer)
    if a.title:
        t = " ".join(a.title.upper())
        size = 46
        ft = ImageFont.truetype(FONT_TITLE, size)
        while ft.getlength(t) > W - 120 and size > 18:
            size -= 2
            ft = ImageFont.truetype(FONT_TITLE, size)
        d.text((W / 2, 150), t, font=ft, fill=(235, 235, 235), anchor="mm")
    if a.subtitle:
        fs = ImageFont.truetype(FONT_TITLE, 24)
        t = " ".join(a.subtitle.upper())
        d.text((W / 2, 215), t, font=fs, fill=(140, 140, 140), anchor="mm")
    title_np = np.asarray(title_layer, np.float32) / 255.0

    def colorize(h, s, v):
        hsv_ = np.stack([h, s, v], -1)
        im = Image.fromarray((np.clip(hsv_, 0, 1) * 255).astype(np.uint8), "HSV").convert("RGB")
        return np.asarray(im, np.float32) / 255.0

    def compose(idx, col, rows, glow=None):
        g = atlas[idx]  # rows, cols, chh, cw
        out = g[..., None] * col[:, :, None, None, :]
        out = out.transpose(0, 2, 1, 3, 4).reshape(rows * chh, cols * cw, 3)
        if glow is not None:
            gi = Image.fromarray((np.clip(glow, 0, 1) * 255).astype(np.uint8)).resize(
                (cols * cw, rows * chh), Image.BICUBIC).filter(ImageFilter.GaussianBlur(cw * 0.6))
            gm = g.transpose(0, 2, 1, 3).reshape(rows * chh, cols * cw)[..., None]
            out = out + (1 - gm) * (np.asarray(gi, np.float32) / 255.0)
        return out

    def frame(fi):
        t = fi / nf
        tau = 2 * math.pi * t
        lumn, hsv, gx, gy = analyze(motion.apply(base_moving, t))
        # gentle wave displacement (in source px)
        amp = S / cols * a.wave
        dx = amp * np.sin(2 * math.pi * CY / S * 2.0 + tau)
        dy = amp * 0.6 * np.sin(2 * math.pi * CX / S * 1.5 + tau + 1.3)
        sx, sy = CX + dx, CY + dy
        L = bilinear(lumn, sx, sy)
        Hh = bilinear(hsv[..., 0], sx, sy)
        Ss = bilinear(hsv[..., 1], sx, sy)
        GX = bilinear(gx, sx, sy)
        GY = bilinear(gy, sx, sy)
        GM = np.hypot(GX, GY)

        # drifting diagonal light band, off-screen at loop ends
        diag = (CX + CY) / (2 * S)
        p = -0.35 + 1.7 * t
        light = a.light * np.exp(-((diag - p) / 0.11) ** 2)
        # shimmer
        shim = 0.07 * np.sin(2 * math.pi * (phase + 2 * t))
        if flat and not motion.effects:
            # black square: sparse slow dust
            L = 0.10 + 0.25 * (sparkle > 0.82) * (0.5 + 0.5 * np.sin(2 * math.pi * (phase + t)))
            Ss = Ss * 0
        Lm = np.clip(L ** 0.8 * (1 + shim) + light * (0.35 + L), 0, 1)

        n = len(ramp_idx)
        ri = np.clip((Lm * (n - 1) + 0.6 * np.sin(2 * math.pi * (phase * 3 + t))).round(), 0, n - 1).astype(int)
        idx = ramp_idx[ri]
        # edge glyphs where gradient is strong
        if not flat:
            ang = (np.degrees(np.arctan2(GY, GX)) + 180) % 180  # gradient dir
            # line direction is perpendicular to gradient
            e = np.where((ang < 22.5) | (ang >= 157.5), e_v,
                np.where(ang < 67.5, e_d1, np.where(ang < 112.5, e_h, e_d2)))
            # screen y is down: gradient at 45deg means line goes '\' ; swap
            e = np.where(e == e_d1, e_d2, np.where(e == e_d2, e_d1, e))
            strong = (GM > gthr) & (Lm > 0.12)
            idx = np.where(strong, e, idx)
        # blank the darkest cells for a clean black ground
        idx = np.where(Lm < 0.07, idx_of[" "], idx)

        V = np.clip(0.52 + 0.55 * Lm ** 0.8, 0, 1)
        Sv = np.clip(Ss * (1.2 - 0.5 * light), 0, 1)
        col = colorize(Hh, Sv, V)
        glow = col * (a.glow * np.clip(Lm, 0, 1) ** 1.2)[..., None] * (Lm >= 0.07)[..., None]
        cover = compose(idx, col, cover_rows, glow)

        # reflection: mirrored, faded, rippling, light glyphs only
        fade = np.exp(-RY / max(1, refl_rows) * 3.2) * 0.55
        ramp_r = 2 * math.pi * (RY / 9.0 - 2 * t)
        rdx = (S / cols) * (1.2 + RY * 0.06) * np.sin(ramp_r + rphase * 0.6)
        rsy = S - 1 - (RY + 0.5) / cover_rows * S * 1.0
        rsx = RX + rdx
        rL = bilinear(lumn, rsx, rsy)
        if flat:
            rL = rL * 0.4
        rH = bilinear(hsv[..., 0], rsx, rsy)
        rS = bilinear(hsv[..., 1], rsx, rsy)
        rL = rL * fade * (1 + 0.25 * np.sin(2 * math.pi * (rphase + t)))
        m = len(refl_idx)
        rr = np.clip((rL / 0.55 * (m - 1)).round(), 0, m - 1).astype(int)
        ridx = refl_idx[rr]
        ridx = np.where(rL < 0.035, idx_of[" "], ridx)
        rcol = colorize(rH, rS * 0.9, np.clip(0.18 + rL * 1.3, 0, 1))
        refl = compose(ridx, rcol, refl_rows)

        out = title_np.copy()
        out[top:top + cover.shape[0], ox:ox + cover.shape[1]] = cover
        y2 = top + cover.shape[0]
        out[y2:y2 + refl.shape[0], ox:ox + refl.shape[1]] = refl
        return (np.clip(out, 0, 1) * 255).astype(np.uint8)

    if a.still:
        Image.fromarray(frame(int(nf * a.still_t) % nf)).save(a.still)
        return

    cmd = ["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24",
           "-s", f"{W}x{H}", "-r", str(a.fps), "-i", "-",
           "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-pix_fmt", "yuv420p",
           "-movflags", "+faststart", a.out]
    p = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    for fi in range(nf):
        p.stdin.write(frame(fi).tobytes())
    p.stdin.close()
    if p.wait() != 0:
        sys.exit("ffmpeg failed")
    if a.gif:
        vf = "fps=12,scale=480:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=full[p];[b][p]paletteuse=dither=none"
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", a.out, "-vf", vf, "-loop", "0", a.gif], check=True)


if __name__ == "__main__":
    main()
