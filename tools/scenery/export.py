"""Cut the graded plates into what the page loads: desktop, phone crop centred on the lookout, and the app rail.

  python export.py GRADED_DIR WEB_PUBLIC_SCENE_DIR
"""
import sys
from pathlib import Path

from PIL import Image

SRC, OUT = Path(sys.argv[1]), Path(sys.argv[2])
OUT.mkdir(parents=True, exist_ok=True)
for time in ("dawn", "dusk", "night"):
    for part, q in (("bg", 84), ("fg", 74)):
        im = Image.open(SRC / f"{time}-{part}.webp")
        w, h = im.size
        im.resize((2560, round(2560 * h / w)), Image.LANCZOS).save(OUT / f"{time}-{part}.webp", quality=q, method=6, alpha_quality=80)
        im.crop((int(w * .55), 0, w, h)).resize((round(1280 * w * .45 / h), 1280), Image.LANCZOS).save(
            OUT / f"{time}-{part}-phone.webp", quality=q - 4, method=6, alpha_quality=80)
im = Image.open(SRC / "night-full.jpg")
w, h = im.size
im.crop((int(w * .70), 0, int(w * .70) + int(h * .33), h)).resize((528, 1600), Image.LANCZOS).save(OUT / "rail.webp", quality=80, method=6)
for p in sorted(OUT.iterdir()):
    print(p.name, p.stat().st_size // 1024, "KB")
