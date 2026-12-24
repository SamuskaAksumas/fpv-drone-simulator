import sys, os

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from geo import *

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
A = os.path.join(ROOT, "game", "assets")
bpy.ops.wm.read_factory_settings(use_empty=True)
T = lambda x, y, z: Matrix.Translation((x, y, z))
RY = lambda a: Matrix.Rotation(a, 4, "Y")
g = Geo()
bb = bevel_box
arm = [(0.082, 0.074), (0.082, -0.074), (-0.082, 0.074), (-0.082, -0.074)]
for x, z in arm:
    L = math.hypot(x, z)
    a = math.atan2(-z, x)
    g.mesh(bb((L, 0.006, 0.0165), 0.0012, 1), "carbon", T(x / 2, -0.012, z / 2) @ RY(a))
    g.cyl(V(x, -0.015, z), V(x, -0.009, z), 0.0165, 0.0165, 20, "carbon")
    g.cyl(V(x, -0.009, z), V(x, -0.005, z), 0.0135, 0.0145, 24, "motorbase")
    g.sweep(
        [V(x, -0.004, z), V(x, 0.0085, z), V(x, 0.0115, z)],
        [0.0143, 0.0143, 0.0095],
        28,
        "motorbell",
        seg=9,
        caps=True,
    )
    g.cyl(V(x, -0.0035, z), V(x, 0.0015, z), 0.0125, 0.0125, 20, "copper", caps=False)
    for k in range(9):
        t = 2 * math.pi * k / 9
        g.beam(
            V(x + 0.004 * math.cos(t), 0.0118, z + 0.004 * math.sin(t)),
            V(x + 0.0125 * math.cos(t), 0.0095, z + 0.0125 * math.sin(t)),
            0.0018,
            0.002,
            "motorbell",
        )
    g.cyl(V(x, 0.011, z), V(x, 0.0235, z), 0.0025, 0.0025, 10, "steel")
    g.cyl(V(x, 0.0165, z), V(x, 0.0215, z), 0.0055, 0.0042, 6, "nut")
    for s in (-1, 0, 1):
        g.pipe(
            [V(x * 0.86, -0.0085, z * 0.86 + s * 0.0022), V(x * 0.3, -0.0085, z * 0.3 + s * 0.0022)],
            0.0011,
            "wire",
            n=5,
        )
g.mesh(bb((0.046, 0.0028, 0.125), 0.001, 1), "carbon", T(0, -0.0095, 0))
g.mesh(bb((0.044, 0.0024, 0.150), 0.001, 1), "carbon", T(0, 0.0215, -0.002))
for x in (-0.0185, 0.0185):
    for z in (-0.07, -0.035, 0.03, 0.066):
        g.cyl(V(x, -0.009, z), V(x, 0.021, z), 0.0026, 0.0026, 8, "standoff")
        g.cyl(V(x, 0.0225, z), V(x, 0.0245, z), 0.003, 0.003, 8, "steel")
g.mesh(bb((0.036, 0.0016, 0.036), 0.0003, 1), "pcb", T(0, -0.002, 0))
g.mesh(bb((0.034, 0.0016, 0.034), 0.0003, 1), "pcb", T(0, 0.006, 0))
for k in range(8):
    g.box(
        V(-0.013 + 0.0037 * k, 0.0078, -0.008 if k % 2 else 0.007), (0.0028, 0.0016, 0.0036), "chip", lm=False
    )
g.mesh(bb((0.031, 0.008, 0.031), 0.001, 1), "chip", T(0, 0.0015, 0.042))
for s in (-1, 1):
    g.mesh(bb((0.0022, 0.03, 0.026), 0.0008, 1), "tpu", T(s * 0.0125, 0.006, -0.071))
g.mesh(
    bb((0.021, 0.021, 0.022), 0.002, 2),
    "camera",
    T(0, 0.0085, -0.074) @ Matrix.Rotation(math.radians(28), 4, "X"),
)
d = nrm(V(0, math.sin(math.radians(28)), -math.cos(math.radians(28))))
c = V(0, 0.0085, -0.074)
g.cyl(c + d * 0.010, c + d * 0.019, 0.0085, 0.0092, 20, "camera")
g.cyl(c + d * 0.0185, c + d * 0.0192, 0.0072, 0.0072, 20, "lens")
g.mesh(bb((0.036, 0.038, 0.078), 0.004, 2), "lipo", T(0, 0.0435, 0.002))
g.mesh(bb((0.0365, 0.012, 0.0785), 0.004, 2), "lipolabel", T(0, 0.046, 0.002))
for z in (-0.02, 0.026):
    g.mesh(bb((0.0385, 0.0405, 0.014), 0.002, 1), "strap", T(0, 0.0435, z))
g.pipe(
    [V(0.006, 0.05, 0.041), V(0.006, 0.052, 0.056), V(0.007, 0.03, 0.062), V(0.006, 0.002, 0.055)],
    0.0021,
    "redwire",
    n=6,
)
g.pipe(
    [V(-0.002, 0.05, 0.041), V(-0.002, 0.052, 0.058), V(-0.003, 0.03, 0.064), V(-0.002, 0.002, 0.055)],
    0.0021,
    "wire",
    n=6,
)
g.mesh(bb((0.016, 0.016, 0.008), 0.001, 1), "yellowplug", T(0.002, 0.036, 0.064))
for s in (-1, 1):
    g.pipe(
        [V(s * 0.012, 0.016, 0.068), V(s * 0.022, 0.03, 0.085), V(s * 0.032, 0.052, 0.098)],
        0.0014,
        "wire",
        n=6,
    )
    g.cyl(V(s * 0.032, 0.052, 0.098), V(s * 0.036, 0.063, 0.103), 0.0065, 0.0065, 14, "tpu")
g.pipe([V(0, -0.004, 0.062), V(0, -0.002, 0.078)], 0.0009, "wire", n=5)
g.beam(V(-0.02, -0.001, 0.079), V(0.02, -0.001, 0.079), 0.002, 0.0015, "wire")
for x, z in arm:
    g.mesh(bb((0.022, 0.012, 0.022), 0.004, 1), "tpu", T(x * 1.0, -0.0205, z * 1.0))
(
    export(g, None, np.zeros((len(g.P), 4, 3)), None, os.path.join(A, "drone"), 9, dict(name="drone"))
    if True
    else 0
)
p = Geo()
R = 0.0648
for b in range(3):
    a0 = 2 * math.pi * b / 3
    N = 14
    rows = []
    for i in range(N + 1):
        t = 0.10 + 0.90 * i / N
        r = R * t
        th = math.atan(0.110 / (2 * math.pi * max(r, 0.012)))
        ch = 0.0062 + 0.0085 * math.sin(min(1, t * 1.25) * math.pi * 0.62) * (
            1 - 0.45 * max(0, t - 0.72) / 0.28
        )
        sw = 0.0025 * math.sin(t * 3.0)
        row = []
        for k in range(5):
            u = k / 4 - 0.5
            cam = 0.0011 * (1 - (2 * u) ** 2)
            x = r
            zz = u * ch + sw
            y = -u * ch * math.sin(th) * 1.0 + cam
            zz = u * ch * math.cos(th) + sw
            ca, sa = math.cos(a0), math.sin(a0)
            row.append(V(x * ca - zz * sa, y, x * sa + zz * ca))
        rows.append(row)
    for i in range(N):
        for k in range(4):
            q = [rows[i][k], rows[i][k + 1], rows[i + 1][k + 1], rows[i + 1][k]]
            p.quad(*q, "prop", lm=False)
            p.quad(*q[::-1], "prop", lm=False)
p.cyl(V(0, -0.0032, 0), V(0, 0.0032, 0), 0.0068, 0.0065, 20, "prop")
export(p, None, np.zeros((len(p.P), 4, 3)), None, os.path.join(A, "prop"), 9, dict(name="prop"))
