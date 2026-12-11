"""Make a still image feel alive: a small library of looping motion effects.

A motion spec is a list of effects (JSON). Every effect loops over t in [0, 1):
time frequencies are whole numbers, so the last frame meets the first.
Coordinates are normalised (0..1, origin top left).

Regions ("in"): {"ellipse": [cx, cy, rx, ry]} or {"rect": [x0, y0, x1, y1]},
optional "feather" (soft edge width, default 0.03) and "exclude": [region, ...].

Geometry effects move pixels (combined into one warp, sampled once):
  transform  scale / rotate / spin / translate a region about a pivot
  flow       looping noise displacement (water, cloud, fire, breath), "bias" adds drift
Light effects change brightness after the warp:
  glow       brightness pulse ("sin" or "beat")
  flicker    irregular brightness (fire, candles)
  sweep      a moving band of light (a gleam)
  pin        put the original pixels back on top (a sticker over a spinning disc)
Top-level "fill": [{"in": region, "from_rotate": [cx, cy, degrees]}] fills a
hidden area from a rotated copy before anything moves.
Particles draw soft dots: rise (embers), fall (ash), float (dust), twinkle (sparkles).
"""
import math

import numpy as np
from PIL import Image, ImageDraw, ImageFilter


def _region_mask(reg, X, Y):
    f = reg.get("feather", 0.03)
    if "ellipse" in reg:
        cx, cy, rx, ry = reg["ellipse"]
        d = np.sqrt(((X - cx) / rx) ** 2 + ((Y - cy) / ry) ** 2)
        m = np.clip((1 - d) * min(rx, ry) / max(f, 1e-4), 0, 1)
    elif "rect" in reg:
        x0, y0, x1, y1 = reg["rect"]
        d = np.minimum.reduce([X - x0, x1 - X, Y - y0, y1 - Y])
        m = np.clip(d / max(f, 1e-4), 0, 1)
    else:
        m = np.ones_like(X)
    m = m * m * (3 - 2 * m)  # smoothstep
    for ex in reg.get("exclude", []):
        m = m * (1 - _region_mask(ex, X, Y))
    return m


def _wave(t, spec, default_freq=1):
    """Periodic signal in [-1, 1] (sin) or [0, 1] (beat)."""
    n = spec.get("freq", default_freq)
    ph = spec.get("phase", 0.0)
    kind = spec.get("pulse", "sin")
    if kind == "beat":  # lub-dub heartbeat
        p = (t * n + ph) % 1.0

        def bump(c, w):
            d = min(abs(p - c), 1 - abs(p - c))
            return math.exp(-(d / w) ** 2)

        return bump(0.0, 0.045) + 0.65 * bump(0.16, 0.04)
    return math.sin(2 * math.pi * (t * n + ph))


class Motion:
    def __init__(self, effects, size, seed=3, fills=None):
        self.effects = effects or []
        self.fills = fills or []
        self.orig = None
        self.S = size
        g = (np.arange(size) + 0.5) / size
        self.X, self.Y = np.meshgrid(g, g)
        self.rng = np.random.default_rng(seed)
        self.masks = []
        self.noise = []
        self.parts = []
        for e in self.effects:
            self.masks.append(_region_mask(e.get("in", {}), self.X, self.Y))
            if e["type"] == "flow":
                k = e.get("waves", 6)
                self.noise.append(dict(
                    th=self.rng.random(k) * 2 * math.pi,
                    fr=e.get("scale", 6.0) * (0.6 + 0.8 * self.rng.random(k)),
                    nt=self.rng.integers(1, e.get("speed", 2) + 1, k),
                    ph=self.rng.random((2, k)) * 2 * math.pi))
            else:
                self.noise.append(None)
            if e["type"] == "particles":
                n = e.get("count", 40)
                self.parts.append(dict(
                    x=self.rng.random(n), y=self.rng.random(n), ph=self.rng.random(n),
                    sp=self.rng.integers(1, e.get("speed", 1) + 1, n),
                    sz=e.get("size", 0.006) * (0.6 + 0.8 * self.rng.random(n))))
            else:
                self.parts.append(None)

    def prepare(self, base):
        """Fill hidden areas before moving things (e.g. disc under a sticker), keep the original for pins."""
        self.orig = base
        out = base.copy()
        S = self.S
        for f in self.fills:
            cx, cy, deg = f["from_rotate"]
            im = Image.fromarray((np.clip(base, 0, 1) * 255).astype(np.uint8))
            rot = np.asarray(im.rotate(deg, resample=Image.BICUBIC, center=(cx * S, cy * S)), np.float32) / 255.0
            m = _region_mask(f["in"], self.X, self.Y)[..., None]
            out = out * (1 - m) + rot * m
        return out

    def apply(self, base, t):
        """base: float32 (S, S, 3) in 0..1. Returns the animated image."""
        if not self.effects:
            return base
        X, Y = self.X, self.Y
        DX = np.zeros_like(X)
        DY = np.zeros_like(Y)
        for e, m, nz in zip(self.effects, self.masks, self.noise):
            ty = e["type"]
            if ty == "transform":
                px, py = e.get("pivot", e.get("in", {}).get("ellipse", [0.5, 0.5])[:2])
                s = 1.0
                if "scale" in e:
                    s += e["scale"].get("amp", 0.05) * _wave(t, e["scale"])
                ang = 0.0
                if "rotate" in e:
                    ang += math.radians(e["rotate"].get("amp", 3)) * _wave(t, e["rotate"])
                if "spin" in e:
                    ang += 2 * math.pi * e["spin"] * t
                tx = ty_ = 0.0
                if "translate" in e:
                    tr = e["translate"]
                    w = _wave(t, tr)
                    w2 = _wave(t, dict(tr, phase=tr.get("phase", 0) + 0.25))
                    tx, ty_ = tr.get("dx", 0) * w, tr.get("dy", 0) * w2 if tr.get("orbit") else tr.get("dy", 0) * w
                # inverse map: dst -> src
                qx, qy = X - px - tx, Y - py - ty_
                c, sn = math.cos(-ang), math.sin(-ang)
                sx = px + (c * qx - sn * qy) / s
                sy = py + (sn * qx + c * qy) / s
                DX += m * (sx - X)
                DY += m * (sy - Y)
            elif ty == "flow":
                a = e.get("amp", 0.01)
                fx = np.zeros_like(X)
                fy = np.zeros_like(Y)
                for i in range(len(nz["th"])):
                    u = X * math.cos(nz["th"][i]) + Y * math.sin(nz["th"][i])
                    tp = 2 * math.pi * nz["nt"][i] * t
                    fx += np.sin(nz["fr"][i] * 2 * math.pi * u + tp + nz["ph"][0, i])
                    fy += np.sin(nz["fr"][i] * 2 * math.pi * u + tp + nz["ph"][1, i])
                k = 1.0 / math.sqrt(len(nz["th"]))
                bx, by = e.get("bias", [0, 0])
                # bias: a looping drift (sawtooth would jump, so use a sine with amp bias)
                DX += m * (a * k * fx + bx * math.sin(2 * math.pi * t))
                DY += m * (a * k * fy * e.get("ystretch", 1.0) + by * math.sin(2 * math.pi * t))
        S = self.S
        if np.any(DX) or np.any(DY):
            img = _sample(base, (X + DX) * S - 0.5, (Y + DY) * S - 0.5)
        else:
            img = base.copy()

        for e, m in zip(self.effects, self.masks):
            if e["type"] == "pin" and self.orig is not None:
                img = img * (1 - m[..., None]) + self.orig * m[..., None]

        for e, m, pt in zip(self.effects, self.masks, self.parts):
            ty = e["type"]
            if ty == "glow":
                w = _wave(t, e)
                if e.get("pulse") != "beat":
                    w = 0.5 + 0.5 * w
                img = img * (1 + e.get("amp", 0.3) * w * m)[..., None]
            elif ty == "flicker":
                n = e.get("speed", 9)
                f = sum(math.sin(2 * math.pi * (t * (n + j * 3) + j * 0.37)) / (j + 1) for j in range(4))
                f2 = np.sin(2 * math.pi * (Y * 3 + t * n)) * 0.5
                img = img * (1 + e.get("amp", 0.3) * m * (0.5 * f + f2) * 0.6)[..., None]
            elif ty == "sweep":
                ang = math.radians(e.get("angle", 30))
                u = (X * math.cos(ang) + Y * math.sin(ang))
                p = -0.3 + 1.6 * ((t * e.get("freq", 1) + e.get("phase", 0)) % 1.0)
                band = np.exp(-((u - p) / e.get("width", 0.05)) ** 2)
                col = np.array(e.get("color", [1, 1, 1]), np.float32)
                img = img + (e.get("strength", 0.5) * band * m)[..., None] * col
            elif ty == "particles":
                img = img + _particles(e, pt, t, S)
        return np.clip(img, 0, 1.5)


def _sample(img, x, y):
    h, w = img.shape[:2]
    x = np.clip(x, 0, w - 1.001)
    y = np.clip(y, 0, h - 1.001)
    x0 = x.astype(int)
    y0 = y.astype(int)
    fx = (x - x0)[..., None]
    fy = (y - y0)[..., None]
    a = img[y0, x0]
    b = img[y0, x0 + 1]
    c = img[y0 + 1, x0]
    d = img[y0 + 1, x0 + 1]
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy


def _particles(e, p, t, S):
    x0, y0, x1, y1 = e.get("rect", [0, 0, 1, 1])
    mode = e.get("motion", "float")
    col = np.array(e.get("color", [1, 0.8, 0.5]), np.float32)
    layer = Image.new("L", (S, S), 0)
    d = ImageDraw.Draw(layer)
    for i in range(len(p["x"])):
        ph = (p["ph"][i] + p["sp"][i] * t) % 1.0
        if mode == "rise":
            fy, fx = 1 - ph, p["x"][i] + 0.04 * math.sin(2 * math.pi * (ph * 2 + p["y"][i]))
            a = math.sin(math.pi * ph)
        elif mode == "fall":
            fy, fx = ph, p["x"][i] + 0.03 * math.sin(2 * math.pi * (ph + p["y"][i]))
            a = math.sin(math.pi * ph)
        elif mode == "twinkle":
            fx, fy = p["x"][i], p["y"][i]
            a = max(0.0, math.sin(2 * math.pi * ph)) ** 6
        else:  # float: slow loops in place
            fx = p["x"][i] + 0.03 * math.sin(2 * math.pi * ph)
            fy = p["y"][i] + 0.03 * math.cos(2 * math.pi * ph)
            a = 0.5 + 0.5 * math.sin(2 * math.pi * (ph * 2))
        px = (x0 + (x1 - x0) * (fx % 1.0)) * S
        py = (y0 + (y1 - y0) * fy) * S
        r = max(1.0, p["sz"][i] * S)
        d.ellipse((px - r, py - r, px + r, py + r), fill=int(255 * a))
    layer = layer.filter(ImageFilter.GaussianBlur(e.get("blur", 1.5)))
    arr = np.asarray(layer, np.float32)[..., None] / 255.0
    return arr * col * e.get("brightness", 1.0)
