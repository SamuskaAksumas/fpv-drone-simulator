import sys, os

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from geo import *
import random

random.seed(7)
QUICK = "quick" in sys.argv
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "game", "assets", "hall")
TMP = os.path.join(ROOT, "blender", "out")
os.makedirs(TMP, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
g = Geo()
W, L = 21.0, 36.0
LC, TC = 5.15, 6.75
BAY = 6.0
SILL, WT = 1.65, 4.95  # half width, half length, chords, window band
g.quad(V(-W, 0, L), V(W, 0, L), V(W, 0, -L), V(-W, 0, -L), "floor", lm=True)
# roof deck: dark profiled sheets on purlins, split per bay
for i in range(12):
    z0 = -L + i * 6
    for sx in (-1, 1):
        a, b = (0, W) if sx > 0 else (-W, 0)
        g.quad(
            V(a, TC + 0.28, z0), V(b, TC + 0.28, z0), V(b, TC + 0.28, z0 + 6), V(a, TC + 0.28, z0 + 6), "deck"
        )


# ---- window wall (+x)
def window(x, z0, z1, y0, y1, nx, mid, side, seed, glass="glass"):
    r = random.Random(seed)
    dx = 0.05 * side
    g.beam(V(x, y0, z0), V(x, y0, z1), 0.09, 0.07, "frame")
    g.beam(V(x, y1, z0), V(x, y1, z1), 0.09, 0.07, "frame")
    g.beam(V(x, mid, z0), V(x, mid, z1), 0.07, 0.05, "frame")
    for i in range(nx + 1):
        z = z0 + (z1 - z0) * i / nx
        g.beam(V(x, y0, z), V(x, y1, z), 0.05 if i % 4 else 0.08, 0.06, "frame", seg=1.2)
    for i in range(nx):
        a = z0 + (z1 - z0) * i / nx
        b = z0 + (z1 - z0) * (i + 1) / nx
        for c, d in ((y0, mid), (mid, y1)):
            q = r.random()
            m = "plywood" if q < 0.045 and c == y0 else ("glass_dirty" if q < 0.28 else glass)
            xx = x - (0.035 * side if m == "plywood" else 0)
            pts = [V(xx, c, a), V(xx, c, b), V(xx, d, b), V(xx, d, a)]
            g.quad(
                *(pts if side > 0 else pts[::-1])[::1],
                m,
                lm=False,
                uv=[[a, c], [b, c], [b, d], [a, d]] if side > 0 else [[a, d], [b, d], [b, c], [a, c]],
            )


for i in range(12):
    z0 = -L + i * BAY
    window(W - 0.05, z0 + 0.22, z0 + BAY - 0.22, SILL, WT, 9, 3.75, 1, 100 + i)
    g.wall(V(W, 0, z0), V(0, 0, 1), BAY, SILL, [], "sill", thick=0.3, out=V(-1, 0, 0))
    g.box(V(W - 0.12, SILL, z0 + 3), (0.36, 0.08, BAY), "concrete")
    g.wall(V(W, WT, z0), V(0, 0, 1), BAY, TC + 0.3 - WT, [], "beige", thick=0.3, out=V(-1, 0, 0))
# ---- left wall (-x): brick plinth, white blockwork, high small windows
for i in range(12):
    z0 = -L + i * BAY
    g.wall(V(-W, 0, z0), V(0, 0, 1), BAY, 1.3, [], "brick", out=V(1, 0, 0))
    hole = i % 3 != 1
    g.wall(
        V(-W, 1.3, z0),
        V(0, 0, 1),
        BAY,
        TC + 0.3 - 1.3,
        [(0.6, 2.0, 5.4, 3.7)] if hole else [],
        "white",
        out=V(1, 0, 0),
    )
    if hole:
        window(-W + 0.02, z0 + 0.6, z0 + 5.4, 3.3, 5.0, 8, 4.4, -1, 200 + i, "glass")


# ---- end walls
def endwall(z, s, holes):
    o = V(-W, 0, z)
    g.wall(o, V(1, 0, 0), 2 * W, 3.45, holes, "white", out=V(0, 0, s))
    g.wall(o + V(0, 3.45, 0), V(1, 0, 0), 2 * W, TC + 0.3 - 3.45, [], "beige", out=V(0, 0, s))
    g.box(V(0, 3.45, z + s * 0.06), (2 * W, 0.12, 0.12), "concrete")


endwall(-L, 1, [(17.2, 0, 18.7, 2.35), (19.0, 0, 19.95, 2.1)])
g.box(V(-3.05, 1.17, -L - 0.1), (1.5, 2.34, 0.08), "blackpaint")
g.box(V(-1.52, 1.05, -L - 0.1), (0.95, 2.1, 0.08), "whitepaint")
g.box(V(-2.45, 1.05, -L - 0.04), (0.12, 0.03, 0.05), "steel")
g.cyl(V(-8.2, 0, -L + 0.12), V(-8.2, 3.6, -L + 0.12), 0.055, 0.055, 10, "redpaint")
g.pipe([V(-8.2, 3.6, -L + 0.12), V(-9.4, 4.1, -L + 0.12), V(-10, 4.1, -L + 0.5)], 0.07, "redpaint")
g.pipe(
    [V(-3.9, 2.75, -L + 0.05), V(8, 2.75, -L + 0.05), V(8, 3.3, -L + 0.05), V(20, 3.3, -L + 0.05)],
    0.02,
    "steel",
    n=6,
)
endwall(L, -1, [(6, 0, 11, 3.2)])
for k in range(32):
    g.box(
        V(-12.5, 0.05 + k * 0.1, L + 0.12), (5, 0.098, 0.03 + 0.02 * (k % 2)), "shutter", lm=False
    )  # roller door


# ---- columns + trusses
def truss(a, b, n, d, mc="truss", ch=0.10, wb=0.055, seg=1.5):
    a = np.array(a, float)
    b = np.array(b, float)
    u = V(0, d, 0)
    for o in (V(0, 0, 0), u):
        g.beam(a + o, b + o, ch, ch * 0.9, mc, seg=seg)
    for i in range(n):
        p = a + (b - a) * i / n
        q = a + (b - a) * (i + 1) / n
        m = (p + q) / 2
        g.beam(p, m + u, wb, wb, mc, seg=1.2)
        g.beam(m + u, q, wb, wb, mc, seg=1.2)
        if i % 2 == 0:
            g.beam(p, p + u, wb * 0.8, wb * 0.8, mc, seg=1.6)
    for p in (a, b):
        g.beam(p, p + u, ch, ch, mc, seg=1.0)


D = TC - LC
for i in range(13):
    z = -L + i * BAY
    zz = min(max(z, -L + 0.25), L - 0.25)
    for s in (-1, 1):
        truss((0.12 * s, LC, zz), (s * (W - 0.2), LC, zz), 6, D)
        g.ibeam(V(s * (W - 0.2), 0, zz), V(s * (W - 0.2), TC, zz), 0.24, 0.2, "column", up=V(1, 0, 0))
        g.box(V(s * (W - 0.2), 0.02, zz), (0.4, 0.04, 0.4), "column", lm=False)
    if i % 2 == 0:
        g.ibeam(V(0, 0, zz), V(0, LC + D, zz), 0.26, 0.24, "column", up=V(0, 0, 1))
        g.box(V(0, 0.025, zz), (0.5, 0.05, 0.5), "column", lm=False)
        for s in (-1, 1):
            g.beam(V(0, LC - 1.3, zz), V(0, LC, zz + s * 1.3), 0.09, 0.09, "truss")
            g.beam(V(0, LC - 1.3, zz), V(s * 1.3, LC, zz), 0.09, 0.09, "truss")
for x in (-0.16, 0.16):
    truss((x, LC - 0.05, -L + 0.25), (x, LC - 0.05, L - 0.25), 24, D, ch=0.13, wb=0.07)
for k in range(-12, 13):
    x = k * 1.72
    if abs(x) < W:
        g.ibeam(V(x, TC + 0.17, -L), V(x, TC + 0.17, L), 0.18, 0.09, "truss", seg=2.0)
for s in (-1, 1):  # bottom-chord bracing
    for i in range(12):
        z = -L + i * BAY
        if i % 3 == 0:
            g.beam(V(s * 7, LC, z), V(s * 14, LC, z + 6), 0.045, 0.045, "truss")
            g.beam(V(s * 14, LC, z), V(s * 7, LC, z + 6), 0.045, 0.045, "truss")
    g.beam(V(s * 10.5, LC, -L), V(s * 10.5, LC, L), 0.06, 0.06, "truss", seg=2)
# ---- luminaires: unlit battens hung under the chords
for x in (-17.5, -12.2, -7, -3.2, 3.2, 7, 12.2, 17.5):
    for i in range(12):
        z = -L + 3 + i * 6
        y = LC - 0.35 - (0.12 if (i * 7 + int(x)) % 5 == 0 else 0)
        g.box(V(x, y, z), (0.16, 0.05, 2.4), "lampbody", lm=False)
        for o in (-0.045, 0.045):
            g.cyl(
                V(x + o, y - 0.045, z - 1.15), V(x + o, y - 0.045, z + 1.15), 0.014, 0.014, 6, "tube", seg=1.2
            )
        for o in (-0.9, 0.9):
            g.beam(V(x, y, z + o), V(x, LC, z + o), 0.008, 0.008, "steel", seg=9)
    if abs(x) > 5:
        g.beam(V(x + 0.2, LC - 0.06, -L), V(x + 0.2, LC - 0.06, L), 0.03, 0.03, "steel", seg=3)
# ---- services
g.pipe([V(3.5, LC + 0.25, -L + 0.2), V(3.5, LC + 0.25, L - 0.2)], 0.055, "redpaint", n=8)
for i in range(11):
    z = -L + 6 + i * 6
    g.pipe([V(3.5, LC + 0.25, z + 0.5), V(18, LC + 0.25, z + 0.5)], 0.022, "redpaint", n=6)
for z in (-24, -6, 12, 30):
    g.pipe(
        [
            V(W - 0.42, 0.1, z + 0.4),
            V(W - 0.42, 4.7, z + 0.4),
            V(W - 1.1, 4.95, z + 0.4),
            V(W - 1.1, LC + 0.6, z + 0.4),
        ],
        0.055,
        "whitepaint",
        n=10,
    )
for z in (-18, 0, 18):  # unit heaters
    g.mesh(bevel_box((0.75, 0.7, 0.55), 0.03), "blackpaint", Matrix.Translation((W - 1.0, 4.0, z + 1)))
    g.cyl(V(W - 1.39, 4.0, z + 1), V(W - 1.36, 4, z + 1), 0.24, 0.24, 16, "steel")
    g.pipe([V(W - 0.7, 4.1, z + 1), V(W - 0.3, 4.1, z + 1), V(W - 0.3, LC, z + 1)], 0.03, "steel", n=6)
g.sweep([V(W - 0.9, 3.1, -30), V(W - 0.9, 3.1, -22)], 0.22, 16, "galv")


# ---- props from the photo: black cabinet, hose-reel post, extinguisher, leaning frames
def cabinet(x, z, ry, s=(1.55, 2.6, 1.5)):
    M = Matrix.Translation((x, s[1] / 2, z)) @ Matrix.Rotation(ry, 4, "Y")
    g.mesh(bevel_box(s, 0.012), "blackpaint", M)
    g.mesh(bevel_box((0.16, 0.22, 0.02), 0.004), "steel", M @ Matrix.Translation((0.1, 0.1, s[2] / 2)))


cabinet(-2.1, -8.5, 0.12)
hx, hz = 1.6, -5.2
for dx, dz in ((-0.32, -0.12), (0.32, -0.12), (-0.12, 0.12), (0.18, 0.14)):
    g.beam(V(hx + dx, 0, hz + dz), V(hx + dx, 1.55, hz + dz), 0.09, 0.09, "rusty", seg=0.8, caps=True)
g.box(V(hx, 0.015, hz), (1.1, 0.03, 0.7), "rusty", lm=False)
g.mesh(
    bevel_box((0.72, 0.72, 0.26), 0.02),
    "redpaint",
    Matrix.Translation((hx + 0.12, 0.98, hz + 0.28)) @ Matrix.Rotation(-0.1, 4, "Y"),
)
g.mesh(bevel_box((0.24, 0.6, 0.22), 0.02), "redpaint", Matrix.Translation((hx - 0.36, 0.95, hz + 0.2)))
g.cyl(V(hx, 0, hz), V(hx, 1.62, hz), 0.055, 0.055, 12, "rusty")
g.cyl(V(hx, 1.55, hz), V(hx, 1.72, hz), 0.085, 0.07, 14, "steel")
g.cyl(V(hx - 0.12, 1.66, hz), V(hx + 0.16, 1.66, hz), 0.05, 0.05, 12, "steel")
g.sweep(
    [
        V(hx + 0.2 + 0.1 * math.cos(t), 1.66 + 0.1 * math.sin(t), hz + 0.0)
        for t in np.linspace(0, 2 * math.pi, 17)
    ],
    0.012,
    6,
    "redpaint",
    seg=9,
)


def extinguisher(x, z, y=0.0):
    g.cyl(V(x, y + 0.02, z), V(x, y + 0.46, z), 0.075, 0.075, 16, "redpaint", seg=0.25)
    g.sweep(
        [V(x, y + 0.46, z), V(x, y + 0.50, z), V(x, y + 0.53, z)],
        [0.075, 0.055, 0.022],
        16,
        "redpaint",
        seg=1,
    )
    g.cyl(V(x, y + 0.53, z), V(x, y + 0.57, z), 0.022, 0.022, 10, "steel")
    g.beam(V(x - 0.02, y + 0.6, z), V(x + 0.12, y + 0.63, z), 0.025, 0.012, "blackpaint", caps=True)
    g.beam(V(x - 0.02, y + 0.57, z), V(x + 0.11, y + 0.575, z), 0.025, 0.012, "blackpaint", caps=True)
    g.pipe(
        [V(x - 0.03, y + 0.56, z), V(x - 0.11, y + 0.5, z), V(x - 0.105, y + 0.15, z)],
        0.011,
        "blackpaint",
        n=6,
    )
    g.cyl(V(x, y + 0.2, z), V(x, y + 0.36, z), 0.0757, 0.0757, 16, "whitepaint", caps=False)


extinguisher(hx + 0.72, hz + 0.1, 0.62)
g.beam(V(hx + 0.72, 0, hz), V(hx + 0.72, 1.2, hz), 0.06, 0.04, "rusty")
extinguisher(-20.6, 10)
extinguisher(-4.4, -35.6)
extinguisher(20.4, 24.6)
for k, (z, w) in enumerate(((-14, 2.6), (-13.4, 2.2))):
    R = rotZ(0.28)
    g.box(V(W - 0.62 - 0.12 * k, 0.62, z), (0.05, 1.2, w), "greenpaint", rot=R)
    g.box(V(W - 0.655 - 0.12 * k, 0.64, z - 0.55), (0.03, 0.8, 0.95), "whitepaint", rot=R)
    g.box(V(W - 0.655 - 0.12 * k, 0.64, z + 0.55), (0.03, 0.8, 0.95), "whitepaint", rot=R)
g.box(V(W - 1.4, 0.012, -15.2), (1.1, 0.02, 0.8), "plywood", rot=rotY(0.3))
# ---- pilot area at the +z end: benches, tyre stacks, crates, net posts
for x in (4, 8.5):
    g.box(V(x, 0.74, 33.4), (2.2, 0.04, 0.8), "plywood", lm=True)
    for a in (-1, 1):
        for b in (-1, 1):
            g.beam(
                V(x + a * 1.0, 0, 33.4 + b * 0.33),
                V(x + a * 1.0, 0.72, 33.4 + b * 0.33),
                0.04,
                0.04,
                "steel",
                seg=0.8,
            )
    g.mesh(bevel_box((0.46, 0.18, 0.34), 0.03), "blackpaint", Matrix.Translation((x - 0.5, 0.85, 33.4)))
    g.mesh(bevel_box((0.22, 0.09, 0.16), 0.02), "yellow", Matrix.Translation((x + 0.3, 0.805, 33.45)))


def tyre(x, y, z, R=0.31, r=0.095):
    ring = [
        V(x + R * math.cos(t) * 0.75, y, z + R * math.sin(t) * 0.75) for t in np.linspace(0, 2 * math.pi, 21)
    ]
    g.sweep(ring, r, 10, "rubber", seg=9)


for x, z, n in (
    (-19.6, 30, 4),
    (-19.0, 29.1, 3),
    (-19.8, 28.4, 2),
    (16, 34.6, 4),
    (17, 34.8, 3),
    (-1.0, 34.9, 2),
):
    for k in range(n):
        tyre(x + random.uniform(-0.03, 0.03), 0.1 + k * 0.19, z + random.uniform(-0.03, 0.03))


def pallet(x, z, ry, y=0):
    R = rotY(ry)
    for k in range(7):
        o = R @ V(-0.54 + k * 0.18, 0, 0)
        g.box(V(x, y + 0.135, z) + o, (0.1, 0.022, 0.8), "wood", rot=R, lm=False)
    for k in (-0.35, 0, 0.35):
        o = R @ V(0, 0, k)
        g.box(V(x, y + 0.075, z) + o, (1.2, 0.09, 0.09), "wood", rot=R, lm=False)


for k in range(5):
    pallet(-18.9, -33.5, 0.04 * k, k * 0.15)
for k in range(3):
    pallet(-17.2, -33.9, 0.1 * k + 0.4, k * 0.15)
g.box(V(-19.4, 0.5, -29.5), (1.2, 1.0, 1.0), "plywood")
g.box(V(-19.6, 0.4, -28.1), (0.9, 0.8, 0.8), "plywood", rot=rotY(0.35))
for x in range(-1, 12, 3):
    g.beam(V(x, 0, 31.6), V(x, 3, 31.6), 0.05, 0.05, "steel")
    g.box(V(x, 0.02, 31.6), (0.4, 0.04, 0.4), "steel", lm=False)
g.beam(V(-1, 3, 31.6), V(11, 3, 31.6), 0.012, 0.012, "steel", seg=4)
# ---- light sources (overcast sky behind the panes)
cols = dict(
    floor=(0.20, 0.20, 0.20),
    deck=(0.035, 0.033, 0.03),
    frame=(0.10, 0.13, 0.12),
    glass=(0.96, 0.98, 1.0),
    glass_dirty=(0.8, 0.86, 0.86),
    plywood=(0.40, 0.27, 0.13),
    sill=(0.17, 0.165, 0.155),
    concrete=(0.25, 0.24, 0.23),
    beige=(0.42, 0.38, 0.27),
    white=(0.62, 0.62, 0.60),
    brick=(0.22, 0.11, 0.08),
    truss=(0.24, 0.21, 0.13),
    column=(0.27, 0.24, 0.15),
    blackpaint=(0.02, 0.025, 0.025),
    whitepaint=(0.66, 0.67, 0.66),
    redpaint=(0.42, 0.02, 0.02),
    steel=(0.25, 0.25, 0.25),
    galv=(0.4, 0.41, 0.42),
    shutter=(0.3, 0.32, 0.33),
    lampbody=(0.55, 0.55, 0.52),
    tube=(0.7, 0.7, 0.7),
    rusty=(0.16, 0.08, 0.05),
    greenpaint=(0.03, 0.07, 0.06),
    yellow=(0.6, 0.4, 0.03),
    rubber=(0.02, 0.02, 0.02),
    wood=(0.32, 0.23, 0.14),
)
E_ = {"glass": 5.2, "glass_dirty": 2.6}
mats = {m: simple_mat(m, cols[m], emit=E_.get(m)) for m in g.mats}
print("QUADS", len(g.P), flush=True)
w = bpy.data.worlds.new("w")
bpy.context.scene.world = w
w.use_nodes = True
w.node_tree.nodes["Background"].inputs[0].default_value = (0, 0, 0, 1)


def wt(m, p):
    return {"floor": 1.5, "deck": 0.45, "beige": 0.6, "sill": 0.9}.get(m, 0.8)


size = 512 if QUICK else 2048
uv = pack(g, size, wt)
if QUICK:
    to_object(g, np.arange(len(g.P)), "ALL", mats)
    preview(
        (5.5, 1.62, 14),
        (-1.5, 1.75, -14),
        os.path.join(TMP, "hall_ref.png"),
        fov=86,
        samples=64,
        res=(1000, 667),
        exposure=0.3,
    )
else:
    lm, vl, _ = bake(g, uv, mats, size, 384, os.path.join(TMP, "hall"), vsamples=1024)
    t = time.time()
    lm = denoise(lm)
    print("denoise", round(time.time() - t, 1))
    export(g, uv, vl, lm, OUT, 18, dict(name="hall", bounds=[-W, 0, -L, W, TC + 0.28, L]))
    pano((4, 1.8, 0), OUT + "_env.hdr", 1024, 160)
