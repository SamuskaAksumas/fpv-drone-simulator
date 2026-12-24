# Resize/convert photo-scanned textures and paint the hall floor mask + graffiti + sky. Run with conda python (PIL, numpy, scipy)
import os, sys, numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from concurrent.futures import ThreadPoolExecutor

R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
S = R + "/assets_src/tex/"
O = R + "/game/assets/tex/"
os.makedirs(O, exist_ok=True)
big = {
    "hangar_concrete_floor",
    "gravel_ground_01",
    "whitewashed_brick",
    "concrete_wall_008",
    "aerial_grass_rock",
}


def conv(f):
    n = f[:-4]
    b = n.rsplit("_", 1)[0]
    im = Image.open(S + f).convert("RGB")
    s = 2048 if b in big and not n.endswith("arm") else 1024
    im = im.resize((s, s), Image.LANCZOS)
    im.save(
        O + n + ".jpg", quality=90 if not n.endswith("nor") else 93, subsampling=0 if n.endswith("nor") else 2
    )


def floormask():
    W, H = 1536, 2634
    rng = np.random.RandomState(4)
    px = W / 42.0
    from scipy.ndimage import gaussian_filter as gf, zoom

    def fb(s, a=1.0):
        o = np.zeros((H, W), np.float32)
        for k in range(5):
            q = max(2, int(s / 2**k))
            z = rng.rand(H // q + 3, W // q + 3).astype(np.float32)
            o += zoom(z, q, order=1)[:H, :W] * 0.5**k
        return (o - o.min()) / (o.max() - o.min())

    dirt = np.clip((fb(260) - 0.42) * 1.9, 0, 1) * 0.6 + np.clip((fb(60) - 0.55) * 2.2, 0, 1) * 0.35
    L = Image.new("L", (W, H), 0)
    d = ImageDraw.Draw(L)
    for gx in (0, -10.5, 10.5):
        x = (gx + 21) * px
        d.line([(x, 0), (x, H)], fill=205, width=2)
    for i in range(13):
        d.line([(0, i * 6 * px), (W, i * 6 * px)], fill=205, width=2)
    r2 = np.random.RandomState(9)
    for _ in range(46):  # cracks
        x, y = r2.rand() * W, r2.rand() * H
        a = r2.rand() * 6.28
        p = [(x, y)]
        for k in range(r2.randint(6, 34)):
            a += r2.randn() * 0.45
            x += np.cos(a) * 7
            y += np.sin(a) * 7
            p.append((x, y))
        d.line(p, fill=r2.randint(110, 200), width=1)
    T = Image.new("L", (W, H), 0)
    t = ImageDraw.Draw(T)
    for _ in range(26):  # tyre arcs, pairs
        cx, cy = r2.rand() * W, r2.rand() * H
        rad = r2.uniform(90, 700)
        a0 = r2.rand() * 360
        for o in (0, r2.uniform(38, 60)):
            t.arc(
                [cx - rad - o, cy - rad - o, cx + rad + o, cy + rad + o],
                a0,
                a0 + r2.uniform(20, 75),
                fill=r2.randint(50, 150),
                width=r2.randint(5, 9),
            )
    T = gf(np.asarray(T, np.float32), 1.6) * (0.45 + 0.9 * fb(24))
    C = Image.new("L", (W, H), 0)
    c = ImageDraw.Draw(C)
    c.arc([W * 0.62, H * 0.30, W * 1.15, H * 0.62], 140, 215, fill=150, width=2)
    c.line([(W * 0.1, H * 0.8), (W * 0.1, H * 0.93)], fill=120, width=4)
    c.line([(W * 0.1, H * 0.8), (W * 0.2, H * 0.8)], fill=120, width=4)
    c.arc([W * 0.2, H * 0.1, W * 0.55, H * 0.35], 200, 300, fill=110, width=2)
    Y = Image.new("L", (W, H), 0)
    y = ImageDraw.Draw(Y)
    for k in range(3):
        y.line([(W * 0.06, H * 0.55 + k * 46), (W * 0.13, H * 0.545 + k * 46)], fill=150, width=5)
    y.rectangle([W * 0.45, H * 0.90, W * 0.80, H * 0.985], outline=170, width=5)
    chalk = np.asarray(C, np.float32) * (0.3 + fb(10))
    yel = np.asarray(Y, np.float32) * np.clip(fb(14) * 2 - 0.6, 0, 1)
    m = np.stack(
        [
            np.clip(dirt * 255 + T * 0.9, 0, 255),
            np.maximum(np.asarray(L, np.float32), 0),
            np.clip(chalk, 0, 255),
            np.clip(yel, 0, 255),
        ],
        -1,
    ).astype(np.uint8)
    m[..., 3] = np.maximum(m[..., 3], 1)
    Image.fromarray(m[:, :, :3]).save(O + "hall_floor_mask.png")
    Image.fromarray(m[:, :, 3]).save(O + "hall_floor_yellow.png")


def graffiti():
    W, H = 2048, 512
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    r = np.random.RandomState(2)
    f = None
    for n in ("ariblk.ttf", "impact.ttf", "arialbd.ttf"):
        try:
            f = n
            ImageFont.truetype(n, 20)
            break
        except Exception:
            f = None
    words = [
        ("OKRE", (35, 175, 215)),
        ("ZONK", (215, 60, 120)),
        ("FLOW", (60, 190, 150)),
        ("RUST 7", (235, 190, 40)),
        ("VOLT", (90, 110, 220)),
        ("NOPE", (230, 230, 230)),
    ]
    x = 20
    for w, c in words:
        fo = ImageFont.truetype(f, r.randint(180, 250))
        lay = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        d = ImageDraw.Draw(lay)
        y = r.randint(70, 150)
        for i, ch in enumerate(w):
            d.text(
                (x + i * 0, y + r.randint(-22, 22)),
                ch,
                font=fo,
                fill=c + (235,),
                stroke_width=13,
                stroke_fill=(16, 16, 22, 245),
            )
            x += int((fo.getlength(ch) if hasattr(fo, "getlength") else fo.getsize(ch)[0]) * 0.86)
        x += 40
        lay = lay.transform(
            lay.size, Image.AFFINE, (1, r.uniform(-0.15, 0.2), 0, r.uniform(-0.02, 0.02), 1, 0), Image.BICUBIC
        )
        im = Image.alpha_composite(im, lay)
        if x > W - 260:
            break
    d = ImageDraw.Draw(im)
    for _ in range(26):
        a, b = r.randint(0, W), r.randint(0, H)
        p = [(a, b)]
        for k in range(12):
            a += r.randint(-34, 46)
            b += r.randint(-34, 34)
            p.append((a, b))
        d.line(
            p,
            fill=tuple(int(v) for v in r.randint(20, 230, 3)) + (200,),
            width=r.randint(4, 8),
            joint="curve",
        )
    im.filter(ImageFilter.GaussianBlur(1.1)).save(O + "graffiti.png")


def steelmask():
    m = R + "/blender/out/steel_mask.npy"
    if os.path.exists(m):
        a = np.load(m)
        Image.fromarray(a[:, :, :3]).save(O + "steel_mask.png")
        Image.fromarray(a[:, :, 3]).save(O + "steel_wet.png")


def foliage():  # branching plants on transparent cards, supersampled 2x
    r = np.random.RandomState(8)
    N = 2048

    def grow(d, x, y, a, l, w, lv, o):
        n = max(3, int(l / 16))
        bend = r.randn() * 0.012
        for k in range(n):
            a += bend + r.randn() * o["wob"] + (1.5708 - a) * o["up"]
            nx, ny = x + np.cos(a) * l / n, y - np.sin(a) * l / n
            c = o["bark"][r.randint(len(o["bark"]))]
            d.line([(x, y), (nx, ny)], fill=c + (255,), width=max(2, int(round(w))))
            x, y = nx, ny
            w *= 1 - o["taper"] / n
            if lv > 0 and k > n * o["clear"][lv] and r.rand() < o["br"] * 3.2 / n * l / 300:
                grow(
                    d,
                    x,
                    y,
                    a + r.choice((-1, 1)) * r.uniform(0.4, 1.0),
                    l * r.uniform(0.38, 0.62),
                    max(2, w * 0.62),
                    lv - 1,
                    o,
                )
            if o["leaf"] and lv <= 1 and r.rand() < o["ld"]:
                q = r.uniform(5, 12)
                t = r.rand() * 3.14
                e = o["leaf"][r.randint(len(o["leaf"]))]
                d.polygon(
                    [
                        (
                            x + np.cos(t + j) * q * (1 if j in (0, 3.14) else 0.5),
                            y + np.sin(t + j) * q * (1 if j in (0, 3.14) else 0.5),
                        )
                        for j in (0, 1.57, 3.14, 4.71)
                    ],
                    fill=e + (255,),
                )
        if lv > 0:
            for j in (-1, 1):
                grow(
                    d,
                    x,
                    y,
                    a + j * r.uniform(0.2, 0.55),
                    l * r.uniform(0.45, 0.65),
                    max(2, w * 0.7),
                    lv - 1,
                    o,
                )

    def card(name, base, stems, o, size):
        im = Image.new("RGBA", (N, N), base + (0,))
        d = ImageDraw.Draw(im)
        for x, a, l, w, lv in stems():
            grow(d, x, N - 4, a, l, w, lv, o)
        im = im.resize((size, size), Image.BOX)
        A = np.asarray(im).copy()
        al = A[..., 3:4] / 255.0
        A[..., :3] = np.where(al > 0.02, A[..., :3], np.array(base))
        Image.fromarray(A).save(O + name + ".png")
        print(name, "coverage", round(float((A[..., 3] > 97).mean()), 2))

    card(
        "bush",
        (92, 84, 56),
        lambda: [
            (N / 2 + r.uniform(-260, 260), 1.57 + r.uniform(-0.8, 0.8), r.uniform(620, 1080), 13, 3)
            for _ in range(13)
        ],
        dict(
            wob=0.05,
            up=0.015,
            taper=0.55,
            clear=[0.2, 0.2, 0.25, 0.3],
            br=0.8,
            bark=[(98, 82, 64), (84, 70, 54), (118, 100, 78)],
            leaf=[(110, 112, 58), (92, 100, 46), (126, 118, 70), (78, 88, 42), (136, 124, 82)],
            ld=0.55,
        ),
        1024,
    )
    card(
        "tree",
        (128, 118, 102),
        lambda: [(N / 2, 1.57 + r.uniform(-0.05, 0.05), 1050, 34, 4)],
        dict(
            wob=0.03,
            up=0.02,
            taper=0.6,
            clear=[0.1, 0.15, 0.2, 0.25, 0.32],
            br=1.15,
            bark=[(134, 124, 108), (116, 106, 92), (152, 142, 126)],
            leaf=None,
            ld=0,
        ),
        1024,
    )
    S2 = 1024
    im = Image.new("RGBA", (S2, S2), (112, 104, 58, 0))
    d = ImageDraw.Draw(im)
    gc = [(140, 128, 76), (104, 108, 50), (158, 142, 92), (90, 98, 44), (126, 112, 66)]
    for k in range(210):
        x = r.uniform(120, 904)
        h = r.uniform(260, 980) * (1 - abs(x - 512) / 860)
        b = r.uniform(-0.55, 0.55)
        p = [(x + b * h * (t**2), S2 - h * t + 0.18 * h * abs(b) * t**4) for t in np.linspace(0, 1, 10)]
        c = gc[r.randint(5)]
        for i in range(9):
            d.line(
                [p[i], p[i + 1]],
                fill=tuple(int(v * (0.55 + 0.5 * i / 9)) for v in c) + (255,),
                width=max(2, int(11 * (1 - i / 9))),
            )
    im.resize((512, 512), Image.BOX).save(O + "grass.png")


JB = dict(floor=floormask, graffiti=graffiti, steel=steelmask, foliage=foliage)
W_ = sys.argv[1:]
J = (
    [((lambda _, k=k: JB[k]()), 0) for k in W_]
    if W_
    else [(conv, f) for f in os.listdir(S)]
    + [
        (lambda _: floormask(), 0),
        (lambda _: graffiti(), 0),
        (lambda _: steelmask(), 0),
        (lambda _: foliage(), 0),
    ]
)
with ThreadPoolExecutor(8) as e:
    for r in [e.submit(a, b) for a, b in J]:
        r.result()
print(len(os.listdir(O)), "files", round(sum(os.path.getsize(O + f) for f in os.listdir(O)) / 1e6), "MB")
