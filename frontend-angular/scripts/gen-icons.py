"""Generate the PNG app icons for the VeriDoc RAG PWA.

Draws the same mark as icon.svg at 4x supersampling and downsamples, so the
raster icons stay crisp at every advertised size. Run from the repo root:

    python frontend-angular/scripts/gen-icons.py
"""

from pathlib import Path

from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / "public"

BLUE_LIGHT = (59, 130, 246)
BLUE = (37, 99, 235)
BLUE_DARK = (30, 58, 138)
FOLD = (191, 219, 254)
SHEET = (255, 255, 255)
BAR_STRONG = (147, 197, 253)
BAR_WEAK = (203, 213, 225)

SS = 4  # supersampling factor


def _gradient(n: int) -> Image.Image:
    """Light-blue to blue diagonal gradient at n x n."""
    grad = Image.new("RGBA", (n, n))
    px = grad.load()
    for y in range(n):
        for x in range(n):
            t = (x + y) / (2 * n - 2)
            px[x, y] = (
                round(BLUE_LIGHT[0] + (BLUE[0] - BLUE_LIGHT[0]) * t),
                round(BLUE_LIGHT[1] + (BLUE[1] - BLUE_LIGHT[1]) * t),
                round(BLUE_LIGHT[2] + (BLUE[2] - BLUE_LIGHT[2]) * t),
                255,
            )
    return grad


def rounded_gradient(size: int, radius_ratio: float, pad_ratio: float = 0.0) -> Image.Image:
    """Blue rounded square with a light diagonal gradient, on transparent bg."""
    n = size * SS
    canvas = Image.new("RGBA", (n, n), (0, 0, 0, 0))

    # Rounded-square mask over the gradient.
    pad = round(n * pad_ratio)
    mask = Image.new("L", (n, n), 0)
    ImageDraw.Draw(mask).rounded_rectangle(
        (pad, pad, n - pad, n - pad),
        radius=round((n - 2 * pad) * radius_ratio),
        fill=255,
    )
    canvas.paste(_gradient(n), (0, 0), mask)
    return canvas


def draw_mark(img: Image.Image, scale: float = 1.0) -> None:
    """Draw the VD document mark, optionally scaled about the centre."""
    n = img.size[0]
    d = ImageDraw.Draw(img)

    def p(v: float) -> float:
        """Map a 512-grid coordinate into this canvas, honouring scale."""
        return n / 2 + (v - 256) * (n / 512) * scale

    def rect(x0, y0, x1, y1, fill, radius=0):
        d.rounded_rectangle(
            (p(x0), p(y0), p(x1), p(y1)),
            radius=round(radius * (n / 512) * scale),
            fill=fill,
        )

    # Sheet.
    rect(148, 108, 364, 420, SHEET, radius=18)
    # Folded corner.
    d.polygon(
        [(p(300), p(108)), (p(364), p(172)), (p(300), p(172))],
        fill=FOLD,
    )
    # "V".
    d.polygon(
        [(p(196), p(214)), (p(222), p(286)), (p(248), p(214)), (p(272), p(214)),
         (p(234), p(314)), (p(210), p(314)), (p(172), p(214))],
        fill=BLUE_DARK,
    )
    # "D".
    d.polygon(
        [(p(266), p(214)), (p(300), p(214)), (p(320), p(222)), (p(333), p(240)),
         (p(338), p(264)), (p(333), p(288)), (p(320), p(306)), (p(300), p(314)),
         (p(266), p(314))],
        fill=BLUE,
    )
    # "D" counter (inner hole) punched with white-ish sheet colour.
    d.polygon(
        [(p(288), p(234)), (p(302), p(238)), (p(311), p(252)), (p(314), p(264)),
         (p(311), p(276)), (p(302), p(290)), (p(288), p(294))],
        fill=SHEET,
    )
    # Citation bars.
    rect(196, 352, 316, 364, BAR_STRONG, radius=6)
    rect(196, 376, 272, 388, BAR_WEAK, radius=6)


def build(size: int, pad_ratio: float = 0.0, scale: float = 1.0, full_bleed: bool = False) -> Image.Image:
    # Maskable icons are cropped by the launcher: fill the whole square and
    # keep the mark inside the ~80% safe zone.
    base = _gradient(size * SS) if full_bleed else rounded_gradient(
        size, radius_ratio=0.22, pad_ratio=pad_ratio
    )
    overlay = Image.new("RGBA", base.size, (0, 0, 0, 0))
    draw_mark(overlay, scale=scale)
    return Image.alpha_composite(base, overlay).resize((size, size), Image.LANCZOS)


def main() -> None:
    targets = [
        ("icon-192.png", 192, 0.0, 1.0, False),
        ("icon-512.png", 512, 0.0, 1.0, False),
        # Maskable: full-bleed square, mark scaled into the safe zone.
        ("icon-maskable-512.png", 512, 0.0, 0.78, True),
    ]
    for name, size, pad, scale, bleed in targets:
        img = build(size, pad_ratio=pad, scale=scale, full_bleed=bleed)
        img.save(OUT / name, "PNG", optimize=True)
        print(f"wrote {name} ({size}x{size}, {img.mode})")

    # Browser-tab icon derived from the same master art.
    build(64).save(OUT / "favicon.ico", "ICO", sizes=[(16, 16), (32, 32), (48, 48), (64, 64)])
    print("wrote favicon.ico")


if __name__ == "__main__":
    main()
