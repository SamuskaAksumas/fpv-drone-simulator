import sys, os

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from geo import *
import random

random.seed(11)
QUICK = "quick" in sys.argv
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "game", "assets", "steel")
TMP = os.path.join(ROOT, "blender", "out")
os.makedirs(TMP, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
g = Geo()
R_ = random.Random(5)
# Layout follows the photo: viewer at +z looking to -z. Powerhouse left of centre, blast furnace right-back, conveyor diagonals, rails to the viewer, river far right.
rng = np.random.RandomState(3)
_G = {}


def noise2(x, z, f, seed):
    if seed not in _G:
        _G[seed] = np.random.RandomState(seed).rand(64, 64)
    G = _G[seed]
    X = (x * f) % 64
    Z = (z * f) % 64
    i = np.floor(X).astype(int)
    j = np.floor(Z).astype(int)
    a = X - i
    b = Z - j
    a = a * a * (3 - 2 * a)
    b = b * b * (3 - 2 * b)
    w = lambda p, q: G[p % 64, q % 64]
    return (w(i, j) * (1 - a) + w(i + 1, j) * a) * (1 - b) + (w(i, j + 1) * (1 - a) + w(i + 1, j + 1) * a) * b


FLAT = [(-75, -62, 75, 30)]


def height(x, z):
    x = np.asarray(x, float)
    z = np.asarray(z, float)
    h = (noise2(x + 500, z + 500, 0.035, 1) - 0.5) * 1.5 + (noise2(x + 500, z + 500, 0.12, 2) - 0.5) * 0.45
    d = np.maximum(np.maximum(-78 - x, x - 82), np.maximum(-70 - z, z - 26))
    k = np.clip(d / 14, 0, 1)
    h = h * (0.12 + 0.88 * k * k * (3 - 2 * k))
    rail = np.clip((np.abs(x + 3) - 5) / 5, 0, 1)
    h = np.where(z > -5, h * rail, h)  # rail bed stays level
    riv = np.clip((x - (118 + 0.25 * (-z))) / 16, 0, 1)
    h = h * (1 - riv) - riv * 4.5
    return h


GX = np.arange(-170, 171, 4.0)
GZ = np.arange(-170, 131, 4.0)
XX, ZZ = np.meshgrid(GX, GZ, indexing="ij")
HH = height(XX, ZZ)
ground_quads = []
for i in range(len(GX) - 1):
    for j in range(len(GZ) - 1):
        a, b, c, d = (
            V(GX[i], HH[i, j + 1], GZ[j + 1]),
            V(GX[i + 1], HH[i + 1, j + 1], GZ[j + 1]),
            V(GX[i + 1], HH[i + 1, j], GZ[j]),
            V(GX[i], HH[i, j], GZ[j]),
        )
        ground_quads.append(len(g.P))

        def gn(x, z):
            e = 1.0
            return nrm(
                V(
                    float(height(x - e, z) - height(x + e, z)),
                    2 * e,
                    float(height(x, z - e) - height(x, z + e)),
                )
            )

        g.quad(a, b, c, d, "ground", n=[gn(p[0], p[2]) for p in (a, b, c, d)], lm=True)
hy = lambda x, z: float(height(x, z))


def legs(x, z, y, w=1.6, d=1.6, m="steelrust", t=0.22, br=True):
    y0 = hy(x, z) - 0.2
    c = [(x - w / 2, z - d / 2), (x + w / 2, z - d / 2), (x + w / 2, z + d / 2), (x - w / 2, z + d / 2)]
    for a in c:
        g.ibeam(V(a[0], y0, a[1]), V(a[0], y, a[1]), t, t, m, seg=3)
    if br:
        n = max(1, int((y - y0) / 3.2))
        for i in range(n):
            u, v = y0 + (y - y0) * i / n, y0 + (y - y0) * (i + 1) / n
            for k in range(4):
                a, b = c[k], c[(k + 1) % 4]
                g.beam(V(a[0], u, a[1]), V(b[0], v, b[1]), 0.08, 0.08, m, seg=3)
                g.beam(V(a[0], v, a[1]), V(b[0], v, b[1]), 0.1, 0.1, m, seg=3)


def shed(
    x, z, w, d, h, rh, m, ry=0, roof="roofrust", doors=(), windows=(), thick=0.25, openend=False, inner=None
):
    """gabled/flat industrial shed, hollow, openings on +z and +-x faces. rh=ridge height"""
    R = rotY(ry)
    c = V(x, 0, z)
    y0 = hy(x, z) - 0.25
    P = lambda a, b, e: c + R @ V(a, 0, e) + V(0, y0 + b, 0)
    X = R @ V(1, 0, 0)
    Z = R @ V(0, 0, 1)
    fr = [h_ for h_ in doors if h_[0] == "z"]
    bk = [h_ for h_ in doors if h_[0] == "Z"]
    lf = [h_ for h_ in doors if h_[0] == "x"]
    rt = [h_ for h_ in doors if h_[0] == "X"]
    it = inner or m
    g.wall(P(-w / 2, 0, d / 2), X, w, h, [q[1:] for q in fr], m, thick, it, out=Z, split=8)
    g.wall(P(-w / 2, 0, -d / 2), X, w, h, [q[1:] for q in bk], m, thick, it, out=-Z, split=8)
    g.wall(P(-w / 2, 0, -d / 2), Z, d, h, [q[1:] for q in lf], m, thick, it, out=-X, split=8)
    g.wall(P(w / 2, 0, -d / 2), Z, d, h, [q[1:] for q in rt], m, thick, it, out=X, split=8)
    o = 0.35
    for s in (-1, 1):
        a = [
            P(s * (w / 2 + o), h - 0.1, d / 2 + o),
            P(0, h + rh, d / 2 + o),
            P(0, h + rh, -d / 2 - o),
            P(s * (w / 2 + o), h - 0.1, -d / 2 - o),
        ]
        a = a if s < 0 else a[::-1]
        if np.cross(a[1] - a[0], a[3] - a[0])[1] < 0:
            a = a[::-1]
        g.quad(*a, roof)
        g.quad(*[q - V(0, 0.06, 0) for q in a[::-1]], "darksteel")
        if rh > 0.05:
            for e, sg in ((d / 2, 1), (-d / 2, -1)):
                t = [P(s * w / 2, h, e), P(0, h, e), P(0, h + rh, e)]
                f = np.cross(t[1] - t[0], t[2] - t[0]) @ (Z * sg)
                t = t if f > 0 else [t[0], t[2], t[1]]
                g.tri(*t, m)
                g.tri(t[0] - Z * sg * 0.1, t[2] - Z * sg * 0.1, t[1] - Z * sg * 0.1, it)
    n = max(2, int(d / 5))
    for i in range(n + 1):
        e = -d / 2 + 0.3 + (d - 0.6) * i / n
        g.beam(P(-w / 2 + thick, h - 0.25, e), P(w / 2 - thick, h - 0.25, e), 0.16, 0.24, "steelrust", seg=3)
        g.beam(P(0, h - 0.25, e), P(0, h + rh - 0.1, e), 0.1, 0.1, "steelrust")
    return P


def gallery(a, b, w=2.8, h=2.7, m="galleryside", roof="roofrust", supports=(), win=True, openb=True):
    """inclined conveyor bridge, hollow with belt frame: flyable"""
    a = np.asarray(a, float)
    b = np.asarray(b, float)
    d = nrm(b - a)
    L = np.linalg.norm(b - a)
    r = nrm(np.cross(d, V(0, 1, 0)))
    u = np.cross(r, d)
    n = max(1, int(round(L / 4)))
    for i in range(n):
        p = a + d * L * i / n
        q = a + d * L * (i + 1) / n
        miss = R_.random() < 0.10
        g.quad(p - r * w / 2, p + r * w / 2, q + r * w / 2, q - r * w / 2, "darksteel")
        g.quad(
            q - r * w / 2 - u * 0.12,
            q + r * w / 2 - u * 0.12,
            p + r * w / 2 - u * 0.12,
            p - r * w / 2 - u * 0.12,
            "steelrust",
        )
        if not miss:
            g.quad(
                p - r * (w / 2 + 0.2) + u * h,
                p + u * (h + 0.45),
                q + u * (h + 0.45),
                q - r * (w / 2 + 0.2) + u * h,
                roof,
            )
            g.quad(
                p + u * (h + 0.45),
                p + r * (w / 2 + 0.2) + u * h,
                q + r * (w / 2 + 0.2) + u * h,
                q + u * (h + 0.45),
                roof,
            )
            g.quad(
                q - r * (w / 2 + 0.2) + u * (h - 0.03),
                q + u * (h + 0.42),
                p + u * (h + 0.42),
                p - r * (w / 2 + 0.2) + u * (h - 0.03),
                "darksteel",
            )
            g.quad(
                q + u * (h + 0.42),
                q + r * (w / 2 + 0.2) + u * (h - 0.03),
                p + r * (w / 2 + 0.2) + u * (h - 0.03),
                p + u * (h + 0.42),
                "darksteel",
            )
        for s in (-1, 1):
            op = win and (i % 3 == 1)
            e = r * s * w / 2
            k = 1.15 if op else h
            f = [p + e - u * 0.3, q + e - u * 0.3, q + e + u * k, p + e + u * k]
            f = f if s > 0 else f[::-1]
            if np.cross(f[1] - f[0], f[3] - f[0]) @ (r * s) < 0:
                f = f[::-1]
            g.quad(*f, m)
            g.quad(*[x - r * s * 0.05 for x in f[::-1]], "darksteel")
            g.beam(p + e - u * 0.3, p + e + u * h, 0.12, 0.12, "steelrust")
            g.beam(p + e - u * 0.3, q + e - u * 0.3, 0.14, 0.3, "steelrust", seg=4)
            if op:
                g.beam(p + e + u * k, q + e + u * h, 0.07, 0.07, "steelrust", seg=4)
            g.beam(p + e + u * h, q + e + u * h, 0.1, 0.12, "steelrust", seg=4)
        g.beam(p - r * 0.55 + u * 0.42, q - r * 0.55 + u * 0.42, 0.07, 0.14, "steelrust", seg=4)
        g.beam(p + r * 0.55 + u * 0.42, q + r * 0.55 + u * 0.42, 0.07, 0.14, "steelrust", seg=4)
        g.quad(
            p - r * 0.5 + u * 0.52,
            p + r * 0.5 + u * 0.52,
            q + r * 0.5 + u * 0.52,
            q - r * 0.5 + u * 0.52,
            "rubber",
            lm=False,
        )
        g.cyl(p - r * 0.55 + u * 0.42, p + r * 0.55 + u * 0.42, 0.07, 0.07, 8, "darksteel", seg=3)
    for t in supports:
        p = a + d * L * t
        legs(p[0], p[2], p[1] - 0.35, 2.3, 1.5)


# ============ powerhouse: tall concrete block with pilasters, hollow, floors with holes
def powerhouse(x, z, w, d, h):
    y = hy(x, z) - 0.3
    o = V(x - w / 2, y, z - d / 2)
    X = V(1, 0, 0)
    Z = V(0, 0, 1)
    bw = 3.4

    def face(org, u, L, out, door=None, seed=0):
        r = random.Random(seed)
        n = int(L / bw)
        b = L / n
        H = []
        for i in range(n):
            c = i * b
            if door is not None and i in door:
                H.append((c + 0.55, 0.3, c + b - 0.55, 5.2))
                H.append((c + 0.7, 6.6, c + b - 0.7, h - 3.2))
                continue
            if r.random() < 0.88:
                H.append((c + 0.8, 3.0, c + b - 0.8, 9.0))
                H.append((c + 0.8, 10.2, c + b - 0.8, h - 3.2))
        g.wall(org, u, L, h, H, "powerconcrete", 0.45, "oldplaster", reveal="powerconcrete", out=out)
        for i in range(n + 1):
            p = org + u * min(max(i * b, 0.35), L - 0.35) + out * 0.28
            g.box(
                p + V(0, h / 2 - 0.6, 0),
                np.abs(u) * 0.75 + np.abs(out) * 0.56 + V(0, h - 1.2, 0),
                "powerconcrete",
            )
        for a, b0, c, e in H:  # steel glazing with broken panes
            if b0 < 1:
                continue
            nn = 4
            mm = int((e - b0) / 1.15)
            for k in range(1, nn):
                p = org + u * (a + (c - a) * k / nn) - out * 0.25
                (
                    g.beam(p + V(0, b0, 0), p + V(0, e, 0), 0.05, 0.05, "steelrust", seg=3)
                    if r.random() < 0.8
                    else None
                )
            for k in range(1, mm):
                p = org - out * 0.25 + V(0, b0 + (e - b0) * k / mm, 0)
                g.beam(p + u * a, p + u * c, 0.045, 0.045, "steelrust", seg=3) if r.random() < 0.75 else None
            for k in range(nn):
                for q in range(mm):
                    if r.random() < 0.30:
                        s0 = org - out * 0.26 + u * (a + (c - a) * k / nn) + V(0, b0 + (e - b0) * q / mm, 0)
                        du = u * (c - a) / nn
                        dv = V(0, (e - b0) / mm, 0)
                        f = [s0, s0 + du, s0 + du + dv, s0 + dv]
                        f = f if np.cross(du, dv) @ out > 0 else f[::-1]
                        g.quad(*f, "dirtyglass", lm=False)
                        g.quad(*[t - out * 0.01 for t in f[::-1]], "dirtyglass", lm=False)
        g.box(
            org + u * L / 2 + out * 0.45 + V(0, h - 1.0, 0),
            np.abs(u) * (L + 1.4) + np.abs(out) * 1.0 + V(0, 0.5, 0),
            "powerconcrete",
        )
        g.box(
            org + u * L / 2 + out * 0.2 + V(0, h + 0.2, 0),
            np.abs(u) * (L + 0.4) + np.abs(out) * 0.4 + V(0, 1.6, 0),
            "powerconcrete",
        )

    face(o + V(0, 0, d), X, w, Z, door=(1, 3), seed=1)
    face(o, X, w, -Z, door=(2,), seed=2)
    face(o, Z, d, -X, door=(1,), seed=3)
    face(o + V(w, 0, 0), Z, d, X, door=(3,), seed=4)

    def slab(yy, holes, t=0.35, m="oldconcrete"):
        xs = sorted({0, w, *[q for a in holes for q in (a[0], a[2])]})
        zs = sorted({0, d, *[q for a in holes for q in (a[1], a[3])]})
        for i in range(len(xs) - 1):
            for j in range(len(zs) - 1):
                cx, cz = (xs[i] + xs[i + 1]) / 2, (zs[j] + zs[j + 1]) / 2
                if any(a[0] < cx < a[2] and a[1] < cz < a[3] for a in holes):
                    continue
                A, B, C_, D = (
                    o + V(xs[i], yy, zs[j + 1]),
                    o + V(xs[i + 1], yy, zs[j + 1]),
                    o + V(xs[i + 1], yy, zs[j]),
                    o + V(xs[i], yy, zs[j]),
                )
                g.quad(A, B, C_, D, m)
                g.quad(*[q - V(0, t, 0) for q in (D, C_, B, A)], m)
        for a in holes:
            for p, q in (
                ((a[0], a[1]), (a[2], a[1])),
                ((a[2], a[1]), (a[2], a[3])),
                ((a[2], a[3]), (a[0], a[3])),
                ((a[0], a[3]), (a[0], a[1])),
            ):
                g.beam(o + V(p[0], yy - t / 2, p[1]), o + V(q[0], yy - t / 2, q[1]), 0.12, t + 0.02, m, seg=2)

    slab(0.35, [])
    slab(9.6, [(4, 3.5, 13, d - 6)])
    slab(h - 0.4, [(6, 5, 10.5, 10), (w - 6, d - 6, w - 2.5, d - 2.5)])
    for cx in (4, 13):
        for cz in (3.5, d - 6):
            g.beam(o + V(cx, 0, cz), o + V(cx, h - 0.6, cz), 0.55, 0.55, "oldconcrete", seg=2)
    for cz in (3.5, 9, d - 6):
        g.beam(o + V(0.4, 9.1, cz), o + V(w - 0.4, 9.1, cz), 0.4, 0.7, "oldconcrete", seg=2)
        g.beam(o + V(0.4, h - 1.1, cz), o + V(w - 0.4, h - 1.1, cz), 0.4, 0.7, "oldconcrete", seg=2)
    g.pipe(
        [o + V(2, 1, 2), o + V(2, 7, 2), o + V(2, 7, d - 3), o + V(w - 2, 7, d - 3)],
        0.35,
        "pipegrey",
        flange=3,
    )
    g.cyl(o + V(8.5, 0.4, 8), o + V(8.5, 4.2, 8), 1.9, 1.9, 24, "greenmachine", seg=1.4)
    g.cyl(o + V(8.5, 4.2, 8), o + V(8.5, 5.3, 8), 1.9, 0.7, 24, "greenmachine")
    # roof plant: penthouse, open steel frame, flues, white exhaust riser
    T = o + V(0, h, 0)
    g.box(T + V(5, 2.6, 6), (4.6, 5.2, 4.6), "oldplaster", skip="y")
    for a in (9, 13.5, 18):
        for b in (3, 8, 13):
            g.ibeam(T + V(a, 0, b), T + V(a, 6.4, b), 0.22, 0.22, "darksteel")
    for b in (3, 8, 13):
        g.beam(T + V(9, 6.4, b), T + V(18, 6.4, b), 0.25, 0.3, "darksteel")
        g.beam(T + V(9, 3.2, b), T + V(18, 3.2, b), 0.18, 0.2, "darksteel")
    for a in (9, 13.5, 18):
        g.beam(T + V(a, 6.4, 3), T + V(a, 6.4, 13), 0.2, 0.25, "darksteel")
    g.box(T + V(13.5, 5.1, 2.9), (9.4, 2.8, 0.12), "redrust")
    g.box(T + V(18.1, 5.1, 8), (0.12, 2.8, 10.2), "redrust")
    g.box(T + V(13.5, 6.65, 8), (9.6, 0.12, 10.4), "roofrust")
    for a, b, H in ((3.6, 4.6, 11.5), (4.9, 4.6, 10.5)):
        g.cyl(T + V(a, 4.8, b), T + V(a, H, b), 0.55, 0.55, 16, "blacksteel", inner=True, caps=False)
    p = o + V(w + 1.0, 0, d - 5)
    g.cyl(p, p + V(0, h + 5, 0), 0.62, 0.62, 16, "whitesteel", seg=3)
    g.cyl(p + V(0, h + 5, 0), p + V(0, h + 10, 0), 0.7, 0.7, 16, "redrust")
    g.cyl(p + V(0, h + 9.6, 0), p + V(0, h + 10.4, 0), 1.5, 1.5, 18, "darksteel")
    g.cyl(p + V(0, h + 10.4, 0), p + V(0, h + 12, 0), 0.9, 1.1, 16, "darksteel")
    for t in np.arange(4, h + 5, 4.5):
        g.box(p + V(0, t, 0), (1.9, 0.08, 1.9), "darksteel", lm=False)
        [
            g.beam(p + V(s * 0.95, t, q * 0.95), p + V(s * 0.95, t + 1, q * 0.95), 0.04, 0.04, "steelrust")
            for s in (-1, 1)
            for q in (-1, 1)
        ]
    return o


powerhouse(-24, -14, 23, 19, 24)


# ============ blast furnace
def furnace(x, z):
    y = hy(x, z)
    B = V(x, y, z)
    g.sweep(
        [B + V(0, 0, 0), B + V(0, 7, 0), B + V(0, 11, 0), B + V(0, 24, 0), B + V(0, 28, 0)],
        [5.2, 5.2, 5.6, 3.6, 2.6],
        28,
        "blacksteel",
        seg=2,
    )
    g.cyl(B + V(0, 8.5, 0), B + V(0, 9.2, 0), 6.7, 6.7, 28, "redrust")  # stack, bustle pipe
    for k in range(14):
        t = 2 * math.pi * k / 14
        q = V(math.cos(t), 0, math.sin(t))
        g.cyl(B + q * 6.5 + V(0, 8.6, 0), B + q * 5.2 + V(0, 5.6, 0), 0.22, 0.16, 8, "steelrust")
    s = 8.2
    for lv in range(6):  # square tower with platforms
        y0, y1 = lv * 6.0, (lv + 1) * 6.0
        k = s * (1 - 0.05 * lv)
        for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            g.ibeam(
                B + V(a * k, y0, b * k),
                B + V(a * k * (0.96 if lv < 5 else 1), y1, b * k * (0.96 if lv < 5 else 1)),
                0.45,
                0.4,
                "blacksteel",
                seg=3,
            )
        for a, b, c, d in ((-1, -1, 1, -1), (1, -1, 1, 1), (1, 1, -1, 1), (-1, 1, -1, -1)):
            g.beam(B + V(a * k, y1, b * k), B + V(c * k, y1, d * k), 0.3, 0.45, "blacksteel", seg=3)
            if lv > 0:
                g.beam(
                    B + V(a * k, y0, b * k),
                    B + V((a + c) / 2 * k, y1, (b + d) / 2 * k),
                    0.2,
                    0.2,
                    "blacksteel",
                    seg=3,
                )
                g.beam(
                    B + V(c * k, y0, d * k),
                    B + V((a + c) / 2 * k, y1, (b + d) / 2 * k),
                    0.2,
                    0.2,
                    "blacksteel",
                    seg=3,
                )
            m = V((a + c) / 2, 0, (b + d) / 2)
            L = 2 * k
            g.box(
                B + m * (k + 0.6) + V(0, y1 + 0.05, 0),
                np.abs(V(1, 0, 0) * m[2]) * (L + 2.4)
                + np.abs(V(0, 0, 1) * m[0]) * (L + 2.4)
                + np.abs(m) * 1.6
                + V(0, 0.08, 0),
                "grating",
                lm=False,
            )
            for q in (0.55, 1.1):
                e = m * (k + 1.35)
                t = V(-m[2], 0, m[0])
                g.beam(
                    B + e - t * (k + 1.2) + V(0, y1 + q, 0),
                    B + e + t * (k + 1.2) + V(0, y1 + q, 0),
                    0.045,
                    0.045,
                    "steelrust",
                    seg=4,
                )
            for q in np.linspace(-1, 1, 8):
                e = m * (k + 1.35)
                t = V(-m[2], 0, m[0])
                g.beam(
                    B + e + t * q * (k + 1.2) + V(0, y1, 0),
                    B + e + t * q * (k + 1.2) + V(0, y1 + 1.1, 0),
                    0.045,
                    0.045,
                    "steelrust",
                )
    T = B + V(0, 36, 0)
    n = 3.4
    for lv in range(4):
        for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            g.ibeam(T + V(a * n, lv * 4, b * n), T + V(a * n, lv * 4 + 4, b * n), 0.3, 0.3, "blacksteel")
        for a, b, c, d in ((-1, -1, 1, -1), (1, -1, 1, 1), (1, 1, -1, 1), (-1, 1, -1, -1)):
            g.beam(T + V(a * n, lv * 4 + 4, b * n), T + V(c * n, lv * 4 + 4, d * n), 0.2, 0.3, "blacksteel")
            g.beam(T + V(a * n, lv * 4, b * n), T + V(c * n, lv * 4 + 4, d * n), 0.14, 0.14, "blacksteel")
        g.box(T + V(0, lv * 4 + 4.1, 0), (2 * n + 2, 0.08, 2 * n + 2), "grating", lm=False, skip="")
    g.sweep(
        [T + V(0, -8, 0), T + V(0, 2, 0), T + V(0, 9, 0), T + V(0, 13, 0)],
        [2.6, 1.6, 1.6, 2.3],
        20,
        "blacksteel",
    )
    g.box(T + V(0, 18, 0), (4.4, 3.2, 4.4), "blacksteel")
    g.beam(T + V(3, 16, 3), T + V(3, 27, 3), 0.16, 0.16, "steelrust")
    g.beam(T + V(-3, 19.6, 0), T + V(7, 19.6, 0), 0.4, 0.7, "blacksteel")
    # uptakes + big downcomer to dust catcher
    for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        g.pipe(
            [
                B + V(a * 1.6, 27, b * 1.6),
                B + V(a * 3.0, 34, b * 3.0),
                B + V(a * 3.0, 44, b * 3.0),
                B + V(0, 50, 0),
            ],
            0.62,
            "blacksteel",
            n=12,
        )
    dc = B + V(-24, 0, 6)
    g.pipe(
        [B + V(0, 50, 0), B + V(-4, 48, 1), dc + V(0, 25, 0), dc + V(0, 20, 0)],
        1.35,
        "blacksteel",
        n=16,
        flange=6,
    )
    g.sweep(
        [dc + V(0, 20, 0), dc + V(0, 17, 0), dc + V(0, 9, 0), dc + V(0, 5.5, 0)],
        [1.3, 3.8, 3.8, 0.8],
        22,
        "blacksteel",
    )
    legs(dc[0], dc[2], dc[1] + 9.5 - dc[1] + y, 7.6, 7.6, "blacksteel", 0.35)
    # inclined skip bridge
    a = B + V(20, 1, 12)
    b = B + V(1, 46, 2)
    d = nrm(b - a)
    r = nrm(np.cross(d, V(0, 1, 0)))
    u = np.cross(r, d)
    L = np.linalg.norm(b - a)
    n = 16
    for i in range(n):
        p, q = a + d * L * i / n, a + d * L * (i + 1) / n
        for s in (-1.5, 1.5):
            for hh in (0, 2.4):
                g.beam(p + r * s + u * hh, q + r * s + u * hh, 0.22, 0.22, "blacksteel", seg=3)
            g.beam(p + r * s, q + r * s + u * 2.4, 0.12, 0.12, "blacksteel", seg=4)
            g.beam(p + r * s, p + r * s + u * 2.4, 0.12, 0.12, "blacksteel")
        g.beam(p - r * 1.5, p + r * 1.5, 0.16, 0.16, "blacksteel")
        g.beam(p - r * 1.5 + u * 2.4, p + r * 1.5 + u * 2.4, 0.12, 0.12, "blacksteel")
        [g.beam(p + r * s, q + r * s, 0.08, 0.14, "steelrust", seg=3) for s in (-0.7, 0.7)]
    # hot stoves
    for k in range(3):
        c = B + V(-13 + k * 7.5, 0, -17)
        g.cyl(c, c + V(0, 26, 0), 3.1, 3.1, 24, "redrust", seg=3, caps=False)
        g.sweep([c + V(0, 26, 0), c + V(0, 28, 0), c + V(0, 29.4, 0)], [3.1, 2.4, 0.3], 24, "redrust")
        [g.cyl(c + V(0, t, 0), c + V(0, t + 0.25, 0), 3.2, 3.2, 24, "steelrust") for t in (6, 13, 20)]
    g.pipe(
        [B + V(-20, 14, -13), B + V(12, 14, -13), B + V(12, 9, -7), B + V(6.4, 8.9, -2)],
        0.9,
        "redrust",
        n=14,
        flange=5,
    )
    for k in range(3):
        c = B + V(-13 + k * 7.5, 14, -13)
        g.cyl(c, c + V(0, 0, -1.5), 0.6, 0.6, 12, "redrust")


furnace(40, -36)
g.cyl(V(27, 0, -22), V(27, 27, -22), 1.35, 1.25, 20, "orangerust", seg=3, inner=True, caps=False)
g.cyl(V(27, 0, -60), V(27, 46, -60), 1.6, 1.3, 20, "orangerust", seg=4, inner=True, caps=False)
# cast house / stockhouse with dark steep roof right of the furnace
shed(
    47,
    -21,
    26,
    17,
    8.5,
    7.5,
    "redrust",
    roof="darkroof",
    doors=(("z", 9, 0, 17, 6.2), ("Z", 10, 0, 16, 5), ("x", 6, 0, 11, 5), ("X", 5, 0, 12, 6)),
    inner="darksteel",
)
shed(
    24,
    -13,
    9,
    13,
    11,
    2.2,
    "whiteplaster",
    ry=0.05,
    roof="roofrust",
    doors=(("z", 2.5, 0, 6.5, 4.5), ("Z", 2.5, 0, 6.5, 4.5), ("z", 3.2, 6.5, 5.8, 9)),
    inner="oldplaster",
)
shed(
    20,
    -32,
    20,
    12,
    9,
    2.5,
    "galleryside",
    roof="roofrust",
    doors=(("z", 4, 0, 9, 5), ("X", 3, 0, 8, 5), ("x", 3, 0, 8, 5)),
    inner="darksteel",
)


# ============ left group
def chimney(x, z, h, r0, r1, m, rings=(), rm="steelrust", base=True):
    y = hy(x, z) - 0.3
    g.cyl(V(x, y, z), V(x, y + h, z), r0, r1, 28, m, seg=4, inner=True, caps=False)
    n = 40
    for t in rings:
        rr = r0 + (r1 - r0) * t / h
        A = [2 * math.pi * k / 28 for k in range(29)]
        P = lambda r, h, q: V(x + r * math.cos(q), y + t + h, z + r * math.sin(q))
        for a0, a1 in zip(A, A[1:]):  # open walkway ring: must not close the flue
            i, o = rr - 0.12, rr + 1.1
            g.quad(P(i, 0.15, a1), P(o, 0.15, a1), P(o, 0.15, a0), P(i, 0.15, a0), rm, lm=False)
            g.quad(P(i, 0, a0), P(o, 0, a0), P(o, 0, a1), P(i, 0, a1), rm, lm=False)
            g.quad(P(o, 0, a1), P(o, 0, a0), P(o, 0.15, a0), P(o, 0.15, a1), rm, lm=False)
        for q in (0.55, 1.1):
            g.sweep(
                [
                    V(x + (rr + 1.05) * math.cos(a), y + t + q, z + (rr + 1.05) * math.sin(a))
                    for a in np.linspace(0, 2 * math.pi, 25)
                ],
                0.03,
                5,
                rm,
                seg=9,
            )
    for t in np.arange(1, h - 1, 3):
        rr = r0 + (r1 - r0) * t / h
        g.beam(V(x, y + t, z + rr + 0.35), V(x, y + t + 3, z + rr + 0.35), 0.5, 0.05, rm, seg=3)
    g.sweep(
        [
            V(x + (r1 + 0.12) * math.cos(a), y + h, z + (r1 + 0.12) * math.sin(a))
            for a in np.linspace(0, 2 * math.pi, 29)
        ],
        0.2,
        6,
        m,
        seg=9,
    )


chimney(-62, -44, 66, 3.6, 2.7, "paleconcrete", (30, 58))
chimney(-14, -66, 52, 2.0, 1.5, "paleconcrete", (46,))
shed(
    -66,
    -26,
    20,
    15,
    9,
    1.0,
    "orangeplaster",
    roof="roofrust",
    doors=(("X", 4, 0, 9, 5.5), ("z", 7, 0, 13, 5), ("x", 5, 0, 10, 5)),
    inner="oldplaster",
)
shed(
    -54,
    -9,
    18,
    12,
    6.2,
    0.5,
    "redbrick",
    roof="tarroof",
    doors=(("z", 6, 0, 11, 4.2), ("X", 4, 0, 8, 4), ("x", 4, 0, 8, 4)),
    inner="oldplaster",
)
shed(
    -50,
    -42,
    30,
    20,
    12,
    2.4,
    "redrust",
    roof="roofrust",
    doors=(("z", 11, 0, 19, 7), ("Z", 12, 0, 18, 6), ("X", 6, 0, 13, 7), ("x", 7, 0, 13, 7)),
    inner="darksteel",
)
shed(
    -62,
    -40,
    9,
    9,
    20,
    0.8,
    "orangeplaster",
    roof="roofrust",
    doors=(("X", 2.5, 13, 6.5, 17), ("z", 2.5, 13.4, 6.5, 17), ("z", 3, 0, 6, 4)),
    inner="oldplaster",
)
shed(
    -37,
    2,
    7,
    6,
    5.4,
    0.8,
    "darksteel",
    roof="roofrust",
    doors=(("z", 1.6, 0, 5.2, 3.6), ("X", 1.4, 0, 4.6, 3.6)),
)
g.sweep([V(-61 + 13 * math.cos(a) * 0, 0, 0) for a in (0, 1)], 1, 4, "redrust") if False else None
gallery((-98, 13.5, 18), (-66, 18, -36), m="yellowsteel", supports=(0.12, 0.35, 0.6))
gallery((-57, 16, -40), (-33, 17.5, -20), m="yellowsteel", supports=(0.5,))
gallery((-60, 19, -46), (-40, 8, -14), m="galleryside", supports=(0.55, 0.8))
gallery((-39, 5.4, 3.5), (-14, 9.8, -1.8), m="galleryside", supports=(0.45,))
gallery((-10, 5.0, 20), (9.5, 15.5, -20), w=3.2, h=2.8, m="galleryside", supports=(0.10, 0.36, 0.62, 0.86))
gallery((14, 10, -10), (33, 8, -20), m="darksteel", supports=(0.5,))


# timber/steel bunker tower in the middle: brown cabin on slatted tower
def bunker(x, z):
    y = hy(x, z)
    legs(x, z, y + 5.2, 5.4, 4.6, "steelrust", 0.3)
    c = V(x, y, z)
    for k in range(9):
        g.box(c + V(0, 5.4 + k * 0.75, 0), (5.6, 0.16, 4.8), "steelrust", lm=False)
    g.box(c + V(0, 8.4, 0), (5.1, 6.2, 4.3), "oldwood", skip="yY")
    g.box(c + V(0, 5.9, 2.45), (5.4, 1.1, 0.1), "whiteplaster")
    P = shed(
        x,
        z,
        6.6,
        5.6,
        4.2,
        0.6,
        "orangeplaster",
        roof="roofrust",
        doors=(("z", 2.6, 1.5, 4.0, 3.4), ("Z", 2, 0.6, 4.6, 3.4)),
        inner="oldplaster",
    )
    return


_h = height
nb = len(g.P)
bunker(17.5, 4.5)


def lift(n0, cond, dy):
    for i in range(n0, len(g.P)):
        if cond(i):
            g.P[i] = g.P[i] + V(0, dy, 0)


# raise the cabin built at ground level onto the slatted tower
mk = {g.mat(m) for m in ("orangeplaster", "roofrust")}
cab = [i for i in range(nb, len(g.P)) if g.M[i] in mk]
first = min(cab)
lift(first, lambda i: True, 12.0)
g.quad(V(14.4, 12.05, 7.2), V(20.6, 12.05, 7.2), V(20.6, 12.05, 1.8), V(14.4, 12.05, 1.8), "oldconcrete")


# concrete frame over the rails + conveyor head house
def frame(x, z, w, d, h, levels, m="oldconcrete", t=0.45):
    y = hy(x, z) - 0.2
    for a in (-1, 1):
        for b in (-1, 0, 1):
            g.beam(
                V(x + a * w / 2, y, z + b * d / 2), V(x + a * w / 2, y + h, z + b * d / 2), t, t, m, seg=1.5
            )
    for l in levels:
        for b in (-1, 0, 1):
            g.beam(V(x - w / 2, y + l, z + b * d / 2), V(x + w / 2, y + l, z + b * d / 2), t, 0.6, m, seg=1.5)
        for a in (-1, 1):
            g.beam(V(x + a * w / 2, y + l, z - d / 2), V(x + a * w / 2, y + l, z + d / 2), t, 0.6, m, seg=1.5)
        g.quad(
            V(x - w / 2, y + l + 0.3, z + d / 2),
            V(x + w / 2, y + l + 0.3, z + d / 2),
            V(x + w / 2, y + l + 0.3, z - d / 2),
            V(x - w / 2, y + l + 0.3, z - d / 2),
            "mossconcrete",
        )
        g.quad(
            V(x - w / 2, y + l + 0.1, z - d / 2),
            V(x + w / 2, y + l + 0.1, z - d / 2),
            V(x + w / 2, y + l + 0.1, z + d / 2),
            V(x - w / 2, y + l + 0.1, z + d / 2),
            m,
        )


frame(-3, 13, 8.4, 7, 7.2, (4.4,))
# steel trestle jungle right of the conveyor (pipe racks)
for k in range(7):
    x = 2 + k * 3.1
    z = -3.5
    for zz in (z - 3, z + 3):
        g.ibeam(V(x, 0, zz), V(x, 5.5, zz), 0.2, 0.2, "steelrust")
        g.beam(V(x, 0, zz), V(min(x + 3.1, 20.6), 5.5, zz), 0.08, 0.08, "steelrust", seg=3)
    g.beam(V(x, 5.5, z - 3), V(x, 5.5, z + 3), 0.18, 0.24, "steelrust")
    g.beam(V(x, 3.2, z - 3), V(x, 3.2, z + 3), 0.14, 0.18, "steelrust")
for zz in (-6.5, -3.5, -0.5):
    for y in (3.2, 5.5):
        g.beam(V(2, y, zz), V(20.6, y, zz), 0.14, 0.2, "steelrust", seg=3)
g.pipe([V(-11, 17, -14), V(24, 17, -14), V(24, 17, -20)], 1.0, "orangerust", n=16, flange=5)
[legs(q, -14, 15.9, 1.8, 1.4) for q in (2, 13)]


# roofless concrete tank house (graffiti)
def ruin(x, z, w, d, h):
    y = hy(x, z) - 0.3
    o = V(x - w / 2, y, z - d / 2)
    X = V(1, 0, 0)
    Z = V(0, 0, 1)
    T = "yellowconcrete"
    g.wall(
        o + V(0, 0, d),
        X,
        w,
        h,
        [(2, 0.9, 4.6, 3.0), (6.4, 0.3, 9.4, 3.4), (w - 4, 1, w - 1.6, 3.0)],
        T,
        0.4,
        out=Z,
    )
    g.wall(o, X, w, h, [(3, 0.4, 6, 3.4)], T, 0.4, out=-Z)
    g.wall(o, Z, d, h, [(4, 0.4, 7, 3.2)], T, 0.4, out=-X)
    g.wall(o + V(w, 0, 0), Z, d, h, [(2.5, 0.4, 6, 3.2)], T, 0.4, out=X)
    for a in np.arange(0, w + 0.1, w / 4):
        g.beam(o + V(a, h + 0.2, -0.6), o + V(a, h + 0.2, d + 0.6), 0.35, 0.45, "mossconcrete")
    for b in (-0.4, d + 0.4):
        g.beam(o + V(-0.6, h + 0.6, b), o + V(w + 0.6, h + 0.6, b), 0.3, 0.3, "yellowsteel", seg=3)
        g.beam(o + V(-0.6, h + 1.6, b), o + V(w + 0.6, h + 1.6, b), 0.06, 0.06, "yellowsteel", seg=3)


ruin(40, 1.5, 15, 11, 4.4)
# right side: long red pipe, red filter house, graffiti wall, rails
g.pipe(
    [
        V(48, 7.2, -8),
        V(66, 7.4, -7),
        V(73, 6.4, -2),
        V(75, 6.2, 6),
        V(76, 3.4, 13),
        V(78, 3.2, 34),
        V(80, 3, 60),
    ],
    1.0,
    "redpipe",
    n=18,
    flange=4.5,
    bend=5,
)
for q in (
    (52, -7.8, 6),
    (59, -7.4, 6.2),
    (66, -7, 6.2),
    (75, 7, 5),
    (77, 20, 2.1),
    (78, 33, 2.0),
    (79, 46, 1.9),
):
    legs(q[0], q[1], q[2] + 0.05, 1.3, 1.3, "redrust", 0.16, br=q[2] > 3)
shed(
    87,
    8,
    14,
    22,
    9.5,
    1.6,
    "redrust",
    roof="roofrust",
    doors=(("z", 4, 0, 9, 5.5), ("x", 12, 0, 17, 5), ("Z", 4, 0, 9, 5), ("x", 3, 5.5, 9, 8.2)),
    inner="darksteel",
)
shed(
    69,
    14.5,
    7,
    4.2,
    4.2,
    0.1,
    "graffwhite",
    roof="tarroof",
    doors=(("z", 3.6, 0, 5.6, 2.6), ("X", 1.2, 0, 3, 2.6)),
    inner="oldplaster",
)
g.wall(V(82.5, -0.2, 22), V(0, 0, 1), 26, 1.6, [], "graffwhite", 0.3, out=V(-1, 0, 0), split=6, ends=True)
gallery((62, 11, -22), (150, 13, -30), m="redrust", supports=(0.12, 0.34, 0.55))
shed(94, -29, 11, 6, 5, 0.8, "redrust", roof="roofrust", doors=(("z", 3, 0, 8, 3.5), ("Z", 3, 0, 8, 3.5)))
cab = len(g.P)
# small graffiti hut in the foreground
shed(
    -17,
    17.5,
    5.4,
    4.6,
    3.6,
    0.1,
    "graffhut",
    roof="mossconcrete",
    doors=(("X", 1.2, 0, 3.2, 2.6), ("Z", 1.5, 0.9, 3.7, 2.5), ("z", 3.4, 1, 4.6, 2.4)),
    inner="oldplaster",
)
# rails + sleepers + catenary portals
for tx in (-4.9, -1.1):
    for s in (-0.72, 0.72):
        g.beam(V(tx + s, 0.17, -4), V(tx + s, 0.17, 126), 0.07, 0.15, "railsteel", seg=4)
    for z in np.arange(-4, 126, 0.75):
        g.box(V(tx, 0.05, z), (2.5, 0.14, 0.24), "sleeper", lm=False, skip="y")
for z in (27, 52, 77, 102):
    for x in (-8, 2):
        g.beam(V(x, 0, z), V(x, 6.6, z), 0.16, 0.16, "darksteel", seg=2)
    g.beam(V(-8, 6.5, z), V(2, 6.5, z), 0.12, 0.14, "darksteel")
    g.beam(V(-8, 5.9, z), V(2, 5.9, z), 0.06, 0.06, "darksteel")
    for x in (-4.9, -1.1):
        g.beam(V(x, 5.4, z), V(x, 6.5, z), 0.05, 0.05, "darksteel")
for x in (-4.9, -1.1):
    g.beam(V(x, 5.4, 24), V(x, 5.4, 104), 0.018, 0.018, "darksteel", seg=8)


# container, rubble, scrap frame, cable reels, barrels
def container(x, z, ry, m, open_=True, L=6, h=1.6):
    R = rotY(ry)
    y = hy(x, z) + 0.12
    c = V(x, y, z)
    for a, b, s in (
        (-1.15, 0, (0.07, h, L)),
        (1.15, 0, (0.07, h, L)),
        (0, -L / 2, (2.3, h, 0.07)),
        (0, L / 2, (2.3, h, 0.07)),
    ):
        g.box(c + R @ V(a, h / 2, b), s, m, rot=R)
    g.box(c + V(0, 0.04, 0), (2.3, 0.08, L), "darksteel", rot=R)
    for k in np.arange(-L / 2, L / 2 + 0.1, 0.6):
        [g.box(c + R @ V(s * 1.21, h / 2, k), (0.07, h, 0.08), m, rot=R, lm=False) for s in (-1, 1)]
    for s in (-1, 1):
        g.beam(c + R @ V(s * 1.18, h, -L / 2), c + R @ V(s * 1.18, h, L / 2), 0.12, 0.1, m)


container(62, 24, 1.05, "bluepaint")


def rock(x, z, r, m, sq=0.6):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=2 if r > 0.35 else 1, radius=1)
    for v in bm.verts:
        v.co = v.co * (r * (0.72 + 0.5 * R_.random()))
        v.co.y *= sq
    g.mesh(bm, m, Matrix.Translation((x, hy(x, z) + r * 0.15, z)) @ Matrix.Rotation(R_.random() * 6, 4, "Y"))
    bm.free()


def rubble(x, z, n, rad, ms=("oldconcrete", "redbrick", "mossconcrete")):
    for _ in range(n):
        a = R_.random() * 6.28
        q = rad * math.sqrt(R_.random())
        px, pz = x + q * math.cos(a), z + q * math.sin(a)
        if R_.random() < 0.55:
            rock(px, pz, R_.uniform(0.12, 0.55), R_.choice(ms))
        else:
            s = R_.uniform(0.2, 1.1)
            g.box(
                V(px, hy(px, pz) + 0.12, pz),
                (s, 0.12 + 0.2 * R_.random(), s * R_.uniform(0.3, 0.9)),
                R_.choice(ms),
                rot=rotY(R_.random() * 6) @ rotZ(R_.uniform(-0.4, 0.4)) @ rotX(R_.uniform(-0.4, 0.4)),
                lm=False,
            )


rubble(22, 24, 60, 6)
rubble(30, 28, 60, 8, ("whitesteel", "oldconcrete", "plastic"))
rubble(47, 14, 40, 4)
rubble(-20, -13, 40, 7)
rubble(-46, 8, 40, 6)
rubble(72, 30, 30, 5, ("plastic", "bluepaint", "oldconcrete"))
rubble(-34, 20, 25, 5)
rubble(9, 8, 25, 4)
for x, z in ((12, 19), (13, 20.1), (-9, 27), (55, -3), (56, -2.2), (33, 12), (-41, 10), (-57, 6), (-58, 5)):
    y = hy(x, z)
    g.cyl(
        V(x, y, z),
        V(x, y + 0.88, z),
        0.29,
        0.29,
        18,
        R_.choice(("bluepaint", "redrust", "yellowsteel")),
        seg=0.3,
    )
frame(-66, 24, 9, 6, 4.2, (3.6,), "steelrust", 0.28)
rubble(-66, 24, 45, 4, ("redrust", "steelrust", "darksteel"))
shed(11, -7, 4, 5, 2.2, 1.4, "galv", roof="galv", doors=(("z", 0.6, 0, 3.4, 2.2), ("Z", 0.6, 0, 3.4, 2.2)))
g.pipe(
    [V(-6.6, 0.3, 18), V(-7.4, 0.25, 30), V(-8.6, 0.25, 45), V(-8, 0.25, 70)],
    0.16,
    "orangeplastic",
    n=8,
    bend=4,
)


# lattice pylon at left edge
def pylon(x, z, h, w):
    y = hy(x, z)
    n = int(h / 3)
    for i in range(n):
        a, b = w * (1 - 0.75 * i / n) / 2, w * (1 - 0.75 * (i + 1) / n) / 2
        u, v = y + h * i / n, y + h * (i + 1) / n
        c = ((-1, -1), (1, -1), (1, 1), (-1, 1))
        for k in range(4):
            p, q = c[k], c[(k + 1) % 4]
            g.beam(
                V(x + p[0] * a, u, z + p[1] * a),
                V(x + p[0] * b, v, z + p[1] * b),
                0.14,
                0.14,
                "steelrust",
                seg=3,
            )
            g.beam(
                V(x + p[0] * a, u, z + p[1] * a),
                V(x + q[0] * b, v, z + q[1] * b),
                0.07,
                0.07,
                "steelrust",
                seg=3,
            )
            g.beam(
                V(x + p[0] * b, v, z + p[1] * b),
                V(x + q[0] * b, v, z + q[1] * b),
                0.07,
                0.07,
                "steelrust",
                seg=3,
            )


pylon(-52, 30, 34, 3.4)
pylon(64, -60, 38, 3.6)
# ---- extra background plant: silos, halls behind, tank
for x, z, w, d, h, m, r in (
    (-86, -70, 36, 24, 13, "redrust", "roofrust"),
    (-4, -88, 46, 24, 14, "galleryside", "roofrust"),
    (8, -52, 18, 14, 10, "whiteplaster", "roofrust"),
    (74, -86, 40, 26, 12, "redbrick", "darkroof"),
    (-30, -52, 18, 14, 15, "redbrick", "roofrust"),
    (100, -66, 24, 16, 9, "orangeplaster", "roofrust"),
):
    shed(
        x,
        z,
        w,
        d,
        h,
        2.2,
        m,
        roof=r,
        doors=(
            ("z", w * 0.3, 0, w * 0.6, 5.5),
            ("Z", w * 0.3, 0, w * 0.6, 5.5),
            ("X", d * 0.3, 0, d * 0.65, 5),
            ("x", d * 0.3, 0, d * 0.65, 5),
        ),
        inner="darksteel",
    )
for k in range(4):
    x = 66 + k * 8.5
    g.cyl(V(x, -0.2, -47), V(x, 15, -47), 3.6, 3.6, 24, "galv", seg=3, caps=False)
    g.sweep([V(x, 15, -47), V(x, 17.2, -47)], [3.6, 0.5], 24, "darkroof")
# river bank wall and quay
g.nocol = False
for z in np.arange(-168, 128, 12):
    x0 = 116 + 0.25 * -z
    x1 = 116 + 0.25 * -(z + 12)
    a, b = V(x0, -4.6, z), V(x1, -4.6, z + 12)
    g.quad(b, a, a + V(0, 5, 0), b + V(0, 5, 0), "oldconcrete")
    g.quad(a, b, b + V(0, 5, 0), a + V(0, 5, 0), "oldconcrete")
OCC = []  # vegetation keep-out: any geometry footprint under 3 m
Pn = np.array(g.P)
Mi = np.array(g.M)
low = (Pn[:, :, 1].min(1) < 2.5) & (Mi != g.mat("ground"))
fp = Pn[low]
occ = np.zeros((400, 400), bool)
ix0 = np.clip(np.floor(fp[:, :, 0].min(1) + 200), 0, 399).astype(int)
ix1 = np.clip(np.floor(fp[:, :, 0].max(1) + 200), 0, 399).astype(int)
iz0 = np.clip(np.floor(fp[:, :, 2].min(1) + 200), 0, 399).astype(int)
iz1 = np.clip(np.floor(fp[:, :, 2].max(1) + 200), 0, 399).astype(int)
for a, b, c, d in zip(ix0, ix1, iz0, iz1):
    occ[a : b + 1, c : d + 1] = True
# road mask shared with the ground shader
W2 = 1024
ex = np.linspace(-170, 170, W2)
ez = np.linspace(-170, 130, W2)
EX, EZ = np.meshgrid(ex, ez, indexing="ij")
roads = [
    [(-98, 42), (-60, 14), (-44, 18), (-30, 30), (-26, 60), (-30, 125)],
    [(-60, 14), (-40, 8), (-32, 6)],
    [(24, -3), (27, 10), (36, 18), (50, 20), (60, 32), (74, 52), (96, 80), (120, 118)],
    [(50, 20), (62, 8), (66, -2), (60, -14)],
    [(36, 18), (24, 14), (14, 12)],
    [(66, -2), (92, -14), (104, -40)],
    [(-98, 42), (-140, 60)],
    [(-32, 6), (-36, -28), (-34, -60), (-60, -78)],
]


def droad(X, Z):
    D = np.full(X.shape, 1e9)
    for r in roads:
        c = []
        for i in range(len(r) - 1):
            p0 = np.array(r[max(i - 1, 0)], float)
            p1 = np.array(r[i], float)
            p2 = np.array(r[i + 1], float)
            p3 = np.array(r[min(i + 2, len(r) - 1)], float)
            for t in np.linspace(0, 1, 9)[: -1 if i < len(r) - 2 else None]:
                c.append(
                    0.5
                    * (
                        (2 * p1)
                        + (-p0 + p2) * t
                        + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t
                        + (-p0 + 3 * p1 - 3 * p2 + p3) * t**3
                    )
                )
        for a, b in zip(c[:-1], c[1:]):
            d = b - a
            t = np.clip(((X - a[0]) * d[0] + (Z - a[1]) * d[1]) / (d @ d + 1e-9), 0, 1)
            D = np.minimum(D, np.hypot(X - a[0] - t * d[0], Z - a[1] - t * d[1]))
    return D


DR = droad(EX, EZ)
road = np.clip(1 - (DR - 2.6) / 1.8, 0, 1)
rut = np.clip(1 - np.abs(np.abs(DR) - 1.0) / 0.45, 0, 1) * road
fg = (
    np.exp(-(((EX - 20) / 17) ** 2 + ((EZ - 34) / 15) ** 2))
    + np.exp(-(((EX + 17) / 9) ** 2 + ((EZ - 14) / 9) ** 2))
    + 0.8 * np.exp(-(((EX - 60) / 20) ** 2 + ((EZ - 44) / 12) ** 2))
)
veg = np.clip((noise2(EX + 400, EZ + 400, 0.045, 7) + 0.34 * fg - 0.36) * 4, 0, 1) * np.clip(
    (noise2(EX + 400, EZ + 400, 0.2, 8) - 0.12) * 2.4, 0, 1
)
inner = np.clip(1 - np.maximum(np.maximum(-40 - EX, EX - 60), np.maximum(-60 - EZ, EZ - 4)) / 10, 0, 1)
veg *= (1 - 0.55 * inner * (1 - np.clip(fg, 0, 1))) * (1 - road)
bal = np.clip(1 - (np.abs(EX + 3) - 4.2) / 1.2, 0, 1) * (EZ > -5)
oc = occ[np.clip(EX + 200, 0, 399).astype(int), np.clip(EZ + 200, 0, 399).astype(int)]
veg *= 1 - bal
wet = np.clip((noise2(EX + 300, EZ + 300, 0.07, 9) - 0.60) * 5, 0, 1) * (road * 0.8 + 0.3 * (1 - veg) * inner)
mask = (np.stack([road, veg, bal, wet], -1).transpose(1, 0, 2) * 255).astype(np.uint8)
np.save(os.path.join(TMP, "steel_mask.npy"), mask)
veglist = []


def scatter(n, kind, test):
    c = 0
    t = 0
    while c < n and t < n * 40:
        t += 1
        x, z = R_.uniform(-150, 112), R_.uniform(-150, 122)
        i = min(W2 - 1, int((x + 170) / 340 * W2))
        j = min(W2 - 1, int((z + 170) / 300 * W2))
        if (
            occ[int(x + 200), int(z + 200)]
            or occ[int(x + 201), int(z + 200)]
            or occ[int(x + 199), int(z + 200)]
            or road[i, j] > 0.15
            or bal[i, j] > 0.05
            or x > 112 + 0.25 * -z
        ):
            continue
        if test(x, z, veg[i, j], inner[i, j]):
            veglist.append(
                [
                    kind,
                    round(x, 2),
                    round(hy(x, z), 2),
                    round(z, 2),
                    round(R_.uniform(0, 6.28), 2),
                    round(R_.uniform(0.7, 1.35), 2),
                ]
            )
            c += 1


scatter(
    1500,
    "bush",
    lambda x, z, v, i: v > 0.5
    and R_.random() < (1.0 if (8 < x < 36 and 18 < z < 50) or (-26 < x < -9 and 5 < z < 24) else 0.16),
)
scatter(170, "tree", lambda x, z, v, i: v > 0.35 and (i < 0.3 or R_.random() < 0.10))
scatter(26000, "grass", lambda x, z, v, i: v > 0.12 + 0.5 * R_.random())
cols = dict(
    ground=(0.13, 0.115, 0.095),
    powerconcrete=(0.41, 0.345, 0.27),
    oldplaster=(0.38, 0.35, 0.30),
    oldconcrete=(0.28, 0.27, 0.24),
    mossconcrete=(0.17, 0.18, 0.10),
    darksteel=(0.06, 0.055, 0.05),
    blacksteel=(0.05, 0.04, 0.038),
    steelrust=(0.13, 0.075, 0.05),
    redrust=(0.24, 0.08, 0.055),
    orangerust=(0.30, 0.12, 0.06),
    roofrust=(0.26, 0.13, 0.09),
    darkroof=(0.075, 0.07, 0.07),
    galleryside=(0.22, 0.15, 0.11),
    yellowsteel=(0.48, 0.27, 0.06),
    whitesteel=(0.55, 0.56, 0.56),
    orangeplaster=(0.38, 0.20, 0.13),
    redbrick=(0.27, 0.12, 0.09),
    tarroof=(0.20, 0.20, 0.19),
    whiteplaster=(0.52, 0.49, 0.44),
    yellowconcrete=(0.42, 0.36, 0.20),
    graffwhite=(0.5, 0.48, 0.45),
    graffhut=(0.40, 0.35, 0.29),
    paleconcrete=(0.42, 0.43, 0.41),
    redpipe=(0.42, 0.12, 0.08),
    pipegrey=(0.22, 0.21, 0.2),
    greenmachine=(0.10, 0.17, 0.13),
    grating=(0.08, 0.06, 0.05),
    railsteel=(0.2, 0.15, 0.12),
    sleeper=(0.12, 0.09, 0.07),
    bluepaint=(0.03, 0.20, 0.33),
    galv=(0.36, 0.36, 0.35),
    oldwood=(0.34, 0.20, 0.10),
    rubber=(0.03, 0.03, 0.03),
    dirtyglass=(0.12, 0.15, 0.15),
    plastic=(0.6, 0.62, 0.62),
    orangeplastic=(0.7, 0.16, 0.04),
)
mats = {m: simple_mat(m, cols[m]) for m in g.mats}
print("QUADS", len(g.P), "veg", len(veglist), flush=True)
sc = bpy.context.scene
w = bpy.data.worlds.new("w")
sc.world = w
w.use_nodes = True
nt = w.node_tree
env = nt.nodes.new("ShaderNodeTexEnvironment")
env.image = bpy.data.images.load(
    os.path.join(ROOT, "assets_src", "hdri", "kloofendal_48d_partly_cloudy_puresky_4k.hdr")
    if os.path.exists(os.path.join(ROOT, "assets_src", "hdri", "kloofendal_48d_partly_cloudy_puresky_4k.hdr"))
    else os.path.join(ROOT, "assets_src", "hdri", "kloofendal_48d_partly_cloudy_puresky.hdr")
)
bg = nt.nodes["Background"]
nt.links.new(env.outputs[0], bg.inputs[0])
# soft cloudy light as in the photo: clamp the sun disc in the HDRI, add a broad veiled sun
mx = nt.nodes.new("ShaderNodeVectorMath")
mx.operation = "MINIMUM"
mx.inputs[1].default_value = (4, 4, 4)
nt.links.new(env.outputs[0], mx.inputs[0])
nt.links.new(mx.outputs[0], bg.inputs[0])
bg.inputs[1].default_value = 1.0
sl = bpy.data.lights.new("sun", "SUN")
sl.energy = 1.5
sl.angle = math.radians(9)
sl.color = (1, 0.93, 0.82)
so = bpy.data.objects.new("sun", sl)
so.rotation_euler = (math.radians(48), 0, math.radians(38))
sc.collection.objects.link(so)
if QUICK:
    to_object(g, np.arange(len(g.P)), "ALL", mats)
    if "b" in sys.argv:
        preview(
            (-30, 9, 30), (-10, 9, -20), os.path.join(TMP, "steel_b.png"), fov=90, samples=32, res=(960, 540)
        )
    else:
        preview(
            (2, 27, 62), (4, 12, -10), os.path.join(TMP, "steel_ref.png"), fov=78, samples=48, res=(1280, 720)
        )
else:
    size = 4096
    uv = pack(
        g,
        size,
        lambda m, p: {"ground": 0.55, "darksteel": 0.6}.get(m, 1.0) if abs(p[:, 0]).max() < 110 else 0.5,
    )
    lm, vl, _ = bake(g, uv, mats, size, 160, os.path.join(TMP, "steel"), vsamples=512)
    t = time.time()
    lm = denoise(lm)
    print("denoise", round(time.time() - t, 1))
    json.dump(veglist, open(OUT + "_veg.json", "w"))
    sd = V(0, 0, 0)
    m3 = so.matrix_world.to_3x3() if False else so.rotation_euler.to_matrix()
    d = m3 @ Vector((0, 0, 1))
    export(
        g,
        uv,
        vl,
        lm,
        OUT,
        45,
        dict(name="steel", bounds=[-168, -5, -168, 168, 90, 128], sun=[d.x, d.z, -d.y]),
    )
    pano((0, 14, 20), OUT + "_env.hdr", 1024, 96)
