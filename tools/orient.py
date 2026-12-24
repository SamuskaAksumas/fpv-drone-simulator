import sys

sys.path.insert(0, "blender")
from geo import *


def chk(n, f, c=None):
    g = Geo()
    f(g)
    P = np.array(g.P)
    m = P.reshape(-1, 3).mean(0) if c is None else np.array(c)
    k = np.cross(P[:, 2] - P[:, 0], P[:, 3] - P[:, 1])
    t = np.all(P[:, 2] == P[:, 3], 1)
    k[t] = np.cross(P[t, 1] - P[t, 0], P[t, 2] - P[t, 0])
    d = ((P.mean(1) - m) * k).sum(1)
    print(f"{n}: outward {int((d>1e-9).sum())}/{len(d)}")


chk("box", lambda g: g.box((1, 2, 3), (1, 1, 1), "m"))
chk("beam", lambda g: g.beam(V(0, 0, 0), V(1, 0, 0), 0.2, 0.2, "m", caps=True))
chk("beam vertical", lambda g: g.beam(V(0, 0, 0), V(0, 1, 0), 0.2, 0.2, "m", caps=True))
chk("cyl", lambda g: g.cyl(V(0, 0, 0), V(0, 2, 0), 0.5, 0.5, 12, "m"))
chk("pipe", lambda g: g.cyl(V(0, 0, 0), V(2, 1, 0), 0.3, 0.3, 12, "m"))
chk("bevel", lambda g: g.mesh(bevel_box((1, 1, 1), 0.1), "m"))
for nm, o, u, out in (
    ("wall+z", V(-5, 0, 0), V(1, 0, 0), V(0, 0, 1)),
    ("wall-z", V(-5, 0, 0), V(1, 0, 0), V(0, 0, -1)),
    ("wall+x", V(0, 0, -5), V(0, 0, 1), V(1, 0, 0)),
    ("wall-x", V(0, 0, -5), V(0, 0, 1), V(-1, 0, 0)),
):
    chk(
        nm,
        lambda g: g.wall(o, u, 10, 4, [], "m", 0.3, out=out, ends=True),
        c=o + u * 5 + V(0, 2, 0) - out * 0.15,
    )
