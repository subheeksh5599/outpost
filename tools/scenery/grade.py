"""Grade the rendered plates: sky, clouds, stars, distance mist, exposure. Writes page-ready WebP.

  uv run --python 3.13 --with OpenEXR --with numpy --with pillow python grade.py RAW_DIR OUT_DIR [times...]
"""
import sys
from pathlib import Path

import numpy as np
import OpenEXR
from PIL import Image

RAW, OUT = Path(sys.argv[1]), Path(sys.argv[2])
TIMES = sys.argv[3:] or ["dawn", "dusk", "night"]
OUT.mkdir(parents=True, exist_ok=True)


def hexc(h):
    c = np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)])
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


LOOK = {
    # sky stops (0 top .. 1 horizon), mist colour, exposure, mist distance, glow (x, y, colour, size, strength)
    "dawn": dict(warm=(.30, .16, .0), sky=[(0, "#9db9d9"), (.40, "#bfd0e2"), (.70, "#dfdfe2"), (.88, "#efdccd"), (1, "#f3e3d3")], mist="#c3d0e2",
                 ev=1.16, far=1050, glow=(.14, .50, "#ffe6c4", .26, .22), cloud=("#ffffff", "#f1ddd2", .62), stars=0),
    "dusk": dict(warm=(.75, .25, .05), sky=[(0, "#1c2450"), (.35, "#3f4a86"), (.64, "#8379ab"), (.85, "#d79c95"), (1, "#eebc98")], mist="#7c6f9e",
                 ev=1.35, far=900, glow=(.18, .50, "#ffb070", .36, .60), cloud=("#7f7cb0", "#dd9a94", .5), stars=.10),
    "night": dict(warm=(.1, .2, .5), sky=[(0, "#04060f"), (.4, "#0a1130"), (.72, "#13205a"), (1, "#2f4c9e")], mist="#15234f",
                  ev=1.6, far=760, glow=(.74, .56, "#4a78ff", .40, .42), cloud=("#223a8c", "#3c61d8", .42), stars=1),
}


def load(p):
    def rgba(q):
        ch = OpenEXR.File(str(q), separate_channels=True).channels()
        return np.stack([ch[c].pixels for c in "RGBA"], -1).astype(np.float64)

    d = rgba(p.with_name(p.stem + "-z.exr"))
    return rgba(p), np.where(d[..., 3] > .01, d[..., 0] / np.maximum(d[..., 3], .01), 1e9)


def film(x):  # soft shoulder, then sRGB
    x = np.maximum(x, 0)
    x = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14)
    x = np.clip(x, 0, 1)
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * x ** (1 / 2.4) - 0.055)


def noise(w, h, sx, sy, seed, octaves=6):
    r = np.random.default_rng(seed)
    t, a, s = np.zeros((h, w)), .5, 1
    for _ in range(octaves):
        g = r.random((max(2, int(sy * s) + 2), max(2, int(sx * s) + 2)))
        t += a * np.asarray(Image.fromarray((g * 65535).astype(np.int32), "I").convert("F").resize((w, h), Image.BICUBIC)) / 65535
        a *= .55
        s *= 2
    return (t - t.min()) / (t.max() - t.min())


def unfilm(c):  # approximate inverse so sky colours land where the palette says
    lo, hi = np.zeros_like(c), np.full_like(c, 20.0)
    target = c
    for _ in range(40):
        m = (lo + hi) / 2
        y = (m * (2.51 * m + .03)) / (m * (2.43 * m + .59) + .14)
        lo, hi = np.where(y < target, m, lo), np.where(y < target, hi, m)
    return (lo + hi) / 2


def sky(w, h, L, horizon=.60):
    yy, xx = np.mgrid[0:h, 0:w]
    t = np.clip(yy / h / horizon, 0, 1)
    stops = [s for s, _ in L["sky"]]
    cols = np.array([hexc(c) for _, c in L["sky"]])
    s = np.stack([np.interp(t, stops, cols[:, i]) for i in range(3)], -1)
    gx, gy, gc, gs, gk = L["glow"]
    d = np.hypot((xx / w - gx) * 1.35, (yy / h - gy) * 1.5)
    s += np.exp(-(d / gs) ** 2)[..., None] * hexc(gc) * gk * .6
    a, b, amt = L["cloud"]
    n = noise(w, h, 3.0, 9, 11) * .62 + noise(w, h, 9, 26, 12) * .38
    band = np.clip(1 - np.abs(t - .60) / .48, 0, 1)
    k = np.clip((n - .47) / .24, 0, 1) ** 1.4 * band * amt
    lit = np.clip((n - .5) * 3, 0, 1)[..., None]
    s = s * (1 - k[..., None]) + (hexc(a) * (1 - lit) + hexc(b) * lit) * k[..., None]
    if L["stars"]:
        r = np.random.default_rng(5)
        st = np.zeros((h, w))
        m = int(620 * L["stars"])
        ys, xs = (r.random(m) ** 1.5 * h * .56).astype(int), r.integers(2, w - 2, m)
        mag = r.random(m) ** 9
        st[ys, xs] = .05 + mag * 1.1
        glow = sum(np.roll(st, (dy, dx), (0, 1)) * np.exp(-(dx * dx + dy * dy) / 1.6) for dx in (-2, -1, 0, 1, 2) for dy in (-2, -1, 0, 1, 2))
        st = glow * .8
        s += (st * np.clip(1 - t, 0, 1) ** .5 * (1 - k))[..., None] * np.array([.82, .9, 1.0])
    return unfilm(np.clip(s, 0, .985))


for tm in TIMES:
    L = LOOK[tm]
    mist = unfilm(hexc(L["mist"]))
    bgc, z = load(RAW / f"{tm}-bg.exr")
    h, w = z.shape
    A = bgc[..., 3:4]
    col = bgc[..., :3] / np.maximum(A, 1e-4) * L["ev"]
    z = np.where(np.isfinite(z) & (z < 1e6), z, 5000)
    yy = np.mgrid[0:h, 0:w][0] / h
    f = 1 - np.exp(-(z / L["far"]) ** 1.25)
    low = np.clip((yy - .50) / .16, 0, 1) * (.55 + .45 * noise(w, h, 4, 10, 3))  # mist pools in the valley
    f = np.clip(f + (1 - f) * low * .80, 0, 1)[..., None]
    S = sky(w, h, L)
    gx, _, _, gs, _ = L["glow"]
    warm = np.exp(-(((np.mgrid[0:h, 0:w][1] / w - gx) * 1.2 / gs) ** 2))[..., None]
    fogc = mist * (1 + warm * np.array(L["warm"]))  # the sun side of the mist is a touch warmer
    img = (col * (1 - f) + fogc * f) * A + S * (1 - A)
    out = film(img)
    out += np.random.default_rng(1).normal(0, .0045, out.shape[:2])[..., None]  # stops banding
    Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8)).save(OUT / f"{tm}-bg.webp", quality=84, method=6)

    fgc, z = load(RAW / f"{tm}-fg.exr")
    A = np.clip(fgc[..., 3:4], 0, 1)
    col = fgc[..., :3] / np.maximum(A, 1e-4) * L["ev"]
    f = (1 - np.exp(-(np.where(z < 1e6, z, 0) / 120) ** 1.5))[..., None] * .8
    out = film(col * (1 - f) + mist * f)
    Image.fromarray((np.concatenate([np.clip(out, 0, 1), A], -1) * 255).astype(np.uint8), "RGBA").save(
        OUT / f"{tm}-fg.webp", quality=84, method=6, alpha_quality=92)
    b = Image.open(OUT / f"{tm}-bg.webp").convert("RGBA")
    b.alpha_composite(Image.open(OUT / f"{tm}-fg.webp").convert("RGBA"))
    b.convert("RGB").save(OUT / f"{tm}-full.jpg", quality=88)
    print(tm, w, h, [(p.name, p.stat().st_size // 1024) for p in sorted(OUT.glob(tm + "*"))])
