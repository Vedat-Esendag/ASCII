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
SHAPE = " .,'`^-_:;!|/\\()<>+*irlcvx7L"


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


FONTS = {
    "sans": "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    "serif": "/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf",
    "light": "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
}


def _box_bg(arr, x0, y0, x1, y1):
    """Median colour of a box's border: what the area looks like without its text."""
    edge = np.concatenate([arr[y0, x0:x1], arr[y1 - 1, x0:x1], arr[y0:y1, x0], arr[y0:y1, x1 - 1]])
    return tuple(int(v) for v in np.median(edge, 0))


def retype(img, spec):
    """Redraw a cover's text crisply ("draw"), or erase it under typed text ("type" with "erase")."""
    S = img.size[0]
    arr = np.asarray(img).copy()
    out = img.copy()
    d = ImageDraw.Draw(out)
    mask = Image.new("L", (S, S), 0)
    cimg = Image.new("RGB", (S, S), (255, 255, 255))
    dm = ImageDraw.Draw(mask)
    dc = ImageDraw.Draw(cimg)
    for tx in spec.get("text", []):
        if tx.get("mode", "type") == "type" and not tx.get("erase"):
            continue
        x0, y0, x1, y1 = (int(v * S) for v in tx["box"])
        if tx.get("erase", True):
            bg = tx.get("bg")
            bg = tuple(int(c * 255) for c in bg) if bg else _box_bg(arr, max(0, x0 - 2), max(0, y0 - 2), min(S, x1 + 2), min(S, y1 + 2))
            d.rectangle((x0, y0, x1, y1), fill=bg)
        if tx.get("mode", "type") != "draw":
            continue
        lines = tx["lines"]
        lh = (y1 - y0) / len(lines)
        fpath = FONTS.get(tx.get("font", "sans"), FONTS["sans"])
        size = int(lh * 0.95)
        f = ImageFont.truetype(fpath, size)
        while size > 6 and max(f.getlength(l) for l in lines) > (x1 - x0):
            size -= 1
            f = ImageFont.truetype(fpath, size)
        col = tuple(int(c * 255) for c in tx.get("color", [1, 1, 1]))
        dc.rectangle((x0, y0, x1, y1), fill=col)
        for i, line in enumerate(lines):
            cy = y0 + (i + 0.5) * lh
            if tx.get("align", "center") == "left":
                dm.text((x0, cy), line, font=f, fill=255, anchor="lm")
            else:
                dm.text(((x0 + x1) / 2, cy), line, font=f, fill=255, anchor="mm")
    return out, mask, cimg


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
    ap.add_argument("--font-size", type=int, default=8)
    ap.add_argument("--still", help="write one frame PNG here and exit")
    ap.add_argument("--seed", type=int, default=7)
    ap.add_argument("--still-t", type=float, default=0.42)
    ap.add_argument("--text-thr", type=float, default=0.22, help="coverage for a drawn-text cell")
    ap.add_argument("--blur", type=float, default=0.35, help="sampling blur, in cells")
    ap.add_argument("--detail", type=float, default=1.4, help="local contrast boost")
    ap.add_argument("--gamma", type=float, default=0.7, help="tone curve, below 1 lifts mid-tones")
    ap.add_argument("--shape", type=int, default=0, help="1: pick glyphs by shape (more detail), 0: tone ramp + edges")
    ap.add_argument("--vmin", type=float, default=0.62, help="lowest colour brightness of a drawn glyph")
    ap.add_argument("--weight", default="Regular", help="JetBrains Mono weight: Thin, ExtraLight, Light, Regular, Medium")
    ap.add_argument("--glow", type=float, default=0.3)
    ap.add_argument("--motion", help="JSON motion spec (see motion.py)")
    ap.add_argument("--light", type=float, default=0.22, help="drifting light band strength")
    ap.add_argument("--wave", type=float, default=0.45, help="gentle wave amplitude, in cells")
    a = ap.parse_args()

    W, H = 1080, 1920
    font = ImageFont.truetype(FONT.replace("Light", a.weight), a.font_size)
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
    src, text_mask_img, text_col_img = retype(src, spec)
    base = np.asarray(src, np.float32) / 255.0
    text_cov = np.asarray(text_mask_img.resize((cols, cover_rows), Image.BOX), np.float32) / 255.0
    text_rgb = np.asarray(text_col_img.resize((cols, cover_rows), Image.NEAREST), np.float32) / 255.0
    motion = Motion(spec.get("effects", []), S, seed=a.seed, fills=spec.get("fill"))
    base_moving = motion.prepare(base)
    blur_r = max(0.8, S / cols * a.blur)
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
            if a.detail > 0:  # local contrast: bring out detail in dark and flat areas
                base_l = blur(lumn[..., None].repeat(3, -1), S / 40)[..., 0]
                lumn = np.clip(lumn + (lumn - base_l) * a.detail, 0, 1)
        soft = blur(lumn[..., None].repeat(3, -1), blur_r * 1.6)[..., 0]
        gx = np.zeros_like(soft)
        gy = np.zeros_like(soft)
        gx[:, 1:-1] = soft[:, 2:] - soft[:, :-2]
        gy[1:-1, :] = soft[2:, :] - soft[:-2, :]
        hsv = np.array(Image.fromarray((np.clip(rgb, 0, 1) * 255).astype(np.uint8)).convert("HSV"),
                       np.float32) / 255.0
        sharp = presence(blur(img, 0.6)) + presence(blur(np.clip(img - 1, 0, 1), 0.6))
        global_sharp = np.clip((sharp - lo) / max(hi - lo, 1e-3), 0, 1)
        return lumn, hsv, gx, gy, global_sharp

    lumn0, _, gx0, gy0, _ = analyze(base)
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

    chars = sorted(set(RAMP + "".join(EDGE.values()) + REFL + SHAPE))
    idx_of = {c: i for i, c in enumerate(chars)}
    atlas = build_atlas(chars, font, cw, chh)
    ramp_idx = np.array([idx_of[c] for c in RAMP])
    refl_idx = np.array([idx_of[c] for c in REFL])
    e_h, e_v, e_d1, e_d2 = (idx_of[EDGE[k]] for k in ("h", "v", "d1", "d2"))
    # shape matching: each glyph's ink in a 3x2 grid of sub-cells
    SR, SC = 3, 2
    shape_idx = np.array([idx_of[c] for c in SHAPE])
    gv = []
    for gi in shape_idx:
        m = atlas[gi]
        v = [m[r * chh // SR:(r + 1) * chh // SR, c * cw // SC:(c + 1) * cw // SC].mean()
             for r in range(SR) for c in range(SC)]
        gv.append(v)
    gv = np.array(gv, np.float32)
    gv = gv / gv.max()
    sub_ox = ((np.arange(SC) + 0.5) / SC - 0.5) * (S / cols)
    sub_oy = ((np.arange(SR) + 0.5) / SR - 0.5) * (S / cover_rows)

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
        g = atlas_all[idx]  # rows, cols, chh, cw
        out = g[..., None] * col[:, :, None, None, :]
        out = out.transpose(0, 2, 1, 3, 4).reshape(rows * chh, cols * cw, 3)
        if glow is not None:
            gi = Image.fromarray((np.clip(glow, 0, 1) * 255).astype(np.uint8)).resize(
                (cols * cw, rows * chh), Image.BICUBIC).filter(ImageFilter.GaussianBlur(cw * 0.6))
            gm = g.transpose(0, 2, 1, 3).reshape(rows * chh, cols * cw)[..., None]
            out = out + (1 - gm) * (np.asarray(gi, np.float32) / 255.0)
        return out

    # printable glyphs available for typed text
    type_chars = [chr(c) for c in range(32, 127)]
    for ch in type_chars:
        if ch not in idx_of:
            idx_of[ch] = len(idx_of)
    if len(idx_of) > atlas.shape[0]:
        extra = [c for c, i in sorted(idx_of.items(), key=lambda kv: kv[1]) if i >= atlas.shape[0]]
        atlas_extra = build_atlas(extra, font, cw, chh)
        atlas_all = np.concatenate([atlas, atlas_extra])
    else:
        atlas_all = atlas

    def type_text(tx, idx, col, glow, t):
        """Write real characters into the grid so small text stays readable."""
        x0, y0, x1, y1 = tx["box"]
        r0, r1 = int(round(y0 * cover_rows)), max(int(round(y0 * cover_rows)) + 1, int(round(y1 * cover_rows)))
        c0, c1 = int(round(x0 * cols)), int(round(x1 * cols))
        idx = idx.copy()
        col = col.copy()
        glow = glow.copy()
        if tx.get("clear", True):
            pad = tx.get("pad", 1)
            rr0, rr1 = max(0, r0 - pad), min(cover_rows, r1 + pad)
            cc0, cc1 = max(0, c0 - pad), min(cols, c1 + pad)
            idx[rr0:rr1, cc0:cc1] = idx_of[" "]
            glow[rr0:rr1, cc0:cc1] *= tx.get("keep_glow", 1.0)
        lines = tx["lines"]
        n = len(lines)
        rgb = np.array(tx.get("color", [1, 1, 1]), np.float32)
        for i, line in enumerate(lines):
            r = r0 + int((i + 0.5) * (r1 - r0) / n)
            if r < 0 or r >= cover_rows:
                continue
            width = c1 - c0
            step = max(1, width // max(1, len(line))) if tx.get("spread", False) else 1
            used = (len(line) - 1) * step + 1
            if tx.get("align", "center") == "left":
                start = c0
            else:
                start = c0 + (width - used) // 2
            for j, ch in enumerate(line):
                c = start + j * step
                if 0 <= c < cols and ch != " ":
                    idx[r, c] = idx_of[ch]
                    b = 0.88 + 0.12 * math.sin(2 * math.pi * (t * 2 + j * 0.07 + i * 0.2))
                    col[r, c] = np.clip(rgb * b, 0, 1)
        return idx, col, glow

    def frame(fi):
        t = fi / nf
        tau = 2 * math.pi * t
        lumn, hsv, gx, gy, lumn_sharp = analyze(motion.apply(base_moving, t))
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
        Lm = np.clip(L ** a.gamma * (1 + shim) + light * (0.35 + L), 0, 1)

        if a.shape and not flat:
            # sample a 3x2 grid inside each cell and pick the glyph whose ink matches it
            vs = []
            for r in range(SR):
                for c in range(SC):
                    v = bilinear(lumn_sharp, sx + sub_ox[c], sy + sub_oy[r])
                    vs.append(v)
            V6 = np.stack(vs, -1)  # rows, cols, 6
            V6 = np.clip(V6 ** 0.8 * (1 + shim[..., None]) + light[..., None] * 0.6, 0, 1)
            mean = V6.mean(-1, keepdims=True)
            # contrast-boost the pattern so structure wins over plain density
            V6 = np.clip(mean + (V6 - mean) * 1.8, 0, 1)
            d = ((V6[:, :, None, :] - gv[None, None]) ** 2).sum(-1)
            idx = shape_idx[d.argmin(-1)]
        else:
            n = len(ramp_idx)
            ri = np.clip((Lm * (n - 1) + 0.6 * np.sin(2 * math.pi * (phase * 3 + t))).round(), 0, n - 1).astype(int)
            idx = ramp_idx[ri]
            # edge glyphs where gradient is strong
            if not flat:
                ang = (np.degrees(np.arctan2(GY, GX)) + 180) % 180  # gradient dir
                e = np.where((ang < 22.5) | (ang >= 157.5), e_v,
                    np.where(ang < 67.5, e_d1, np.where(ang < 112.5, e_h, e_d2)))
                e = np.where(e == e_d1, e_d2, np.where(e == e_d2, e_d1, e))
                strong = (GM > gthr) & (Lm > 0.12)
                idx = np.where(strong, e, idx)
        # blank the darkest cells for a clean black ground
        idx = np.where(Lm < 0.07, idx_of[" "], idx)

        V = np.clip(a.vmin + (1.05 - a.vmin) * Lm ** 0.7, 0, 1)
        Sv = np.clip(Ss * (1.2 - 0.5 * light), 0, 1)
        col = colorize(Hh, Sv, V)
        glow = col * (a.glow * np.clip(Lm, 0, 1) ** 1.2)[..., None] * (Lm >= 0.07)[..., None]
        if text_cov.max() > 0:
            # crisp drawn text: solid strokes by coverage, so letters stay readable
            tc = text_cov
            tglyph = np.where(tc > 0.62, idx_of["#"], np.where(tc > 0.4, idx_of["*"], idx_of["+"]))
            on = tc > a.text_thr
            idx = np.where(on, tglyph, idx)
            pulse = 0.9 + 0.1 * math.sin(2 * math.pi * t * 2)
            col = np.where(on[..., None], np.clip(text_rgb * pulse, 0, 1), col)
            glow = np.where(on[..., None], text_rgb * 0.25, glow)
        for tx in spec.get("text", []):
            if tx.get("mode", "type") == "type":
                idx, col, glow = type_text(tx, idx, col, glow, t)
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
