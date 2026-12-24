"""Geometry builder + Cycles light baking + binary export. Authoring space = game space (Y up, metres)."""

import bpy, bmesh, math, json, os, sys, time, numpy as np
from mathutils import Vector, Matrix

V = lambda *a: np.array(a, dtype=float)


def nrm(v):
    return v / (np.linalg.norm(v) + 1e-12)


class Geo:
    def __init__(s):
        s.P = []
        s.N = []
        s.U = []
        s.M = []
        s.K = []
        s.C = []
        s.F = []
        s.mats = []
        s.xf = None
        s.nocol = False

    def mat(s, m):
        if m not in s.mats:
            s.mats.append(m)
        return s.mats.index(m)

    def quad(s, a, b, c, d, m, uv=None, n=None, lm=None, scale=1.0, off=(0, 0)):
        """corners CCW seen from outside. lm None=auto(by size), True lightmap, False vertex-lit"""
        p = np.array([a, b, c, d], float)
        e1 = p[1] - p[0]
        e2 = p[3] - p[0]
        fn = np.cross(p[2] - p[0], p[3] - p[1])
        l = np.linalg.norm(fn)
        if l < 1e-9:
            return
        fn /= l
        if uv is None:  # metric world-box mapping
            ax = np.argmax(np.abs(fn))
            u = p[:, [2, 1]] if ax == 0 else (p[:, [0, 2]] if ax == 1 else p[:, [0, 1]])
            uv = u * scale + np.array(off)
        if n is None:
            n = np.repeat(fn[None], 4, 0)
        w = max(np.linalg.norm(e1), np.linalg.norm(p[2] - p[3]))
        h = max(np.linalg.norm(e2), np.linalg.norm(p[2] - p[1]))
        if lm is None:
            lm = min(w, h) >= 0.45 and w * h > 0.6
        s.P.append(p)
        s.N.append(np.asarray(n, float))
        s.U.append(np.asarray(uv, float))
        s.M.append(s.mat(m))
        s.K.append(1 if lm else 0)
        s.C.append(0 if s.nocol else 1)

    def tri(s, a, b, c, m, **k):
        s.quad(a, b, c, c, m, **k)

    def box(s, c, size, m, rot=None, skip="", lm=None, scale=1.0, seg=None):
        """skip: string of faces to omit among 'xXyYzZ' (lower=neg)"""
        c = np.asarray(c, float)
        h = np.asarray(size, float) / 2
        R = np.eye(3) if rot is None else rot
        F = {
            "x": ((-1, -1, -1), (-1, -1, 1), (-1, 1, 1), (-1, 1, -1)),
            "X": ((1, -1, 1), (1, -1, -1), (1, 1, -1), (1, 1, 1)),
            "y": ((-1, -1, -1), (1, -1, -1), (1, -1, 1), (-1, -1, 1)),
            "Y": ((-1, 1, 1), (1, 1, 1), (1, 1, -1), (-1, 1, -1)),
            "z": ((1, -1, -1), (-1, -1, -1), (-1, 1, -1), (1, 1, -1)),
            "Z": ((-1, -1, 1), (1, -1, 1), (1, 1, 1), (-1, 1, 1)),
        }
        for k, f in F.items():
            if k in skip:
                continue
            loc = [np.array(q) * h for q in f]
            ax = "xyz".index(k.lower())
            uv = np.array(
                [[q[2], q[1]] if ax == 0 else ([q[0], q[2]] if ax == 1 else [q[0], q[1]]) for q in loc]
            ) * scale + np.array([(c[0] + c[2]) * 0.37 % 7, (c[1] + c[2]) * 0.21 % 5])
            s.quad(*[c + R @ q for q in loc], m, uv=uv, lm=lm)

    def beam(s, a, b, w, h, m, seg=1.5, caps=False, up=None, scale=1.0):
        """rectangular member a->b, vertex-lit, subdivided every seg metres"""
        a = np.asarray(a, float)
        b = np.asarray(b, float)
        d = b - a
        L = np.linalg.norm(d)
        if L < 1e-6:
            return
        d /= L
        u = np.array([0, 1.0, 0]) if up is None else np.asarray(up, float)
        if abs(d @ u) > 0.98:
            u = np.array([1.0, 0, 0])
        r = nrm(np.cross(d, u))
        u = np.cross(r, d)
        n = max(1, int(round(L / seg)))
        o = (a[0] * 0.7 + a[2] * 0.3) % 5
        co = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
        for i in range(n):
            p0 = a + d * L * i / n
            p1 = a + d * L * (i + 1) / n
            for k in range(4):
                (x0, y0), (x1, y1) = co[k], co[(k + 1) % 4]
                q = lambda p, x, y: p + r * x * w / 2 + u * y * h / 2
                wd = w if k % 2 == 0 else h
                s.quad(
                    q(p0, x0, y0),
                    q(p1, x0, y0),
                    q(p1, x1, y1),
                    q(p0, x1, y1),
                    m,
                    lm=False,
                    uv=[
                        [L * i / n * scale + o, 0],
                        [L * (i + 1) / n * scale + o, 0],
                        [L * (i + 1) / n * scale + o, wd * scale],
                        [L * i / n * scale + o, wd * scale],
                    ],
                )
        if caps:
            for p, sg in ((a, -1), (b, 1)):
                c = [p + r * x * w / 2 + u * y * h / 2 for x, y in co]
                s.quad(*(c if sg < 0 else c[::-1]), m, lm=False)

    def ibeam(s, a, b, h, w, m, t=0.012, seg=1.5, up=None):
        a = np.asarray(a, float)
        b = np.asarray(b, float)
        d = nrm(b - a)
        u = np.array([0, 1.0, 0]) if up is None else np.asarray(up, float)
        if abs(d @ u) > 0.98:
            u = np.array([1.0, 0, 0])
        r = nrm(np.cross(d, u))
        u = np.cross(r, d)
        s.beam(a + u * (h / 2 - t / 2), b + u * (h / 2 - t / 2), w, t, m, seg, up=u)
        s.beam(a - u * (h / 2 - t / 2), b - u * (h / 2 - t / 2), w, t, m, seg, up=u)
        s.beam(a, b, t * 0.8, h - 2 * t, m, seg, up=u)

    def cyl(s, a, b, r0, r1, n, m, seg=2.0, caps=True, scale=1.0, inner=False, lm=False, arc=(0, 1)):
        a = np.asarray(a, float)
        b = np.asarray(b, float)
        s.sweep([a, b], [r0, r1], n, m, seg, caps, scale, inner, lm, arc)

    def sweep(s, path, rad, n, m, seg=2.0, caps=False, scale=1.0, inner=False, lm=False, arc=(0, 1)):
        pts = [np.asarray(p, float) for p in path]
        rr = rad if hasattr(rad, "__len__") else [rad] * len(pts)
        Q = []
        Rr = []
        for i in range(len(pts) - 1):
            k = max(1, int(round(np.linalg.norm(pts[i + 1] - pts[i]) / seg)))
            for j in range(k):
                Q.append(pts[i] + (pts[i + 1] - pts[i]) * j / k)
                Rr.append(rr[i] + (rr[i + 1] - rr[i]) * j / k)
        Q.append(pts[-1])
        Rr.append(rr[-1])
        T = []
        for i in range(len(Q)):
            T.append(nrm(Q[min(i + 1, len(Q) - 1)] - Q[max(i - 1, 0)]))
        u = np.array([0, 1.0, 0])
        if abs(T[0] @ u) > 0.95:
            u = np.array([1.0, 0, 0])
        rings = []
        nr = []
        L = 0
        Ls = []
        for i, (q, t) in enumerate(zip(Q, T)):
            r = nrm(np.cross(t, u))
            u = np.cross(r, t)
            ang = [2 * math.pi * (arc[0] + (arc[1] - arc[0]) * k / n) for k in range(n + 1)]
            nn = [r * math.cos(g) + u * math.sin(g) for g in ang]
            nr.append(nn)
            rings.append([q + v * Rr[i] for v in nn])
            if i:
                L += np.linalg.norm(q - Q[i - 1])
            Ls.append(L)
        C = max(1, round(2 * math.pi * max(Rr) * (arc[1] - arc[0]) * scale))
        for i in range(len(Q) - 1):
            for k in range(n):
                q = [rings[i][k], rings[i][k + 1], rings[i + 1][k + 1], rings[i + 1][k]]
                nn = [nr[i][k], nr[i][k + 1], nr[i + 1][k + 1], nr[i + 1][k]]
                uv = [
                    [k / n * C, Ls[i] * scale],
                    [(k + 1) / n * C, Ls[i] * scale],
                    [(k + 1) / n * C, Ls[i + 1] * scale],
                    [k / n * C, Ls[i + 1] * scale],
                ]
                if np.cross(q[1] - q[0], q[3] - q[0]) @ nn[0] < 0:
                    q = [q[1], q[0], q[3], q[2]]
                    nn = [nn[1], nn[0], nn[3], nn[2]]
                    uv = [uv[1], uv[0], uv[3], uv[2]]
                s.quad(*q, m, uv=uv, n=nn, lm=lm)
                if inner:
                    s.quad(*q[::-1], m, uv=uv[::-1], n=[-x for x in nn[::-1]], lm=lm)
        if caps:
            for i, sg in ((0, -1), (len(Q) - 1, 1)):
                if Rr[i] < 1e-4:
                    continue
                for k in range(n):
                    t = [Q[i], rings[i][k], rings[i][k + 1]]
                    f = np.cross(t[1] - t[0], t[2] - t[0]) @ T[i] * sg
                    if f < 0:
                        t = [t[0], t[2], t[1]]
                    s.tri(*t, m, lm=False)

    def pipe(s, path, r, m, n=12, bend=None, seg=2.0, scale=1.0, flange=None, fm=None):
        """polyline with rounded elbows"""
        bend = bend or r * 2.2
        P = [np.asarray(p, float) for p in path]
        out = [P[0]]
        for i in range(1, len(P) - 1):
            d0 = nrm(P[i - 1] - P[i])
            d1 = nrm(P[i + 1] - P[i])
            l = min(bend, np.linalg.norm(P[i - 1] - P[i]) * 0.45, np.linalg.norm(P[i + 1] - P[i]) * 0.45)
            A = P[i] + d0 * l
            B = P[i] + d1 * l
            for t in np.linspace(0, 1, 7):
                out.append((1 - t) ** 2 * A + 2 * t * (1 - t) * P[i] + t * t * B)
        out.append(P[-1])
        s.sweep(out, r, n, m, seg, True, scale)
        if flange:
            for i in range(len(P) - 1):
                L = np.linalg.norm(P[i + 1] - P[i])
                d = nrm(P[i + 1] - P[i])
                for t in np.arange(flange * 0.5, L - 0.3, flange):
                    c = P[i] + d * t
                    s.cyl(c - d * 0.05, c + d * 0.05, r * 1.13, r * 1.13, n, fm or m, caps=True)

    def wall(
        s, o, u, L, H, holes, m, thick=0.3, m2=None, reveal=None, out=None, split=None, scale=1.0, ends=False
    ):
        """vertical wall from o along u (unit), openings [(u0,v0,u1,v1)]. front faces 'out'; back uses m2"""
        o = np.asarray(o, float)
        u = nrm(np.asarray(u, float))
        up = V(0, 1, 0)
        n = np.cross(u, up) if out is None else nrm(np.asarray(out, float))
        fl = (np.cross(u, up) @ n) < 0
        m2 = m2 or m
        rv = reveal or m
        xs = sorted(
            {
                0,
                L,
                *[h[0] for h in holes],
                *[h[2] for h in holes],
                *(np.arange(split, L, split) if split and not holes else []),
            }
        )
        ys = sorted({0, H, *[h[1] for h in holes], *[h[3] for h in holes]})
        inh = lambda x, y: any(h[0] < x < h[2] and h[1] < y < h[3] for h in holes)
        P = lambda x, y, z: o + u * x + up * y - n * z
        for j in range(len(ys) - 1):
            i = 0
            while i < len(xs) - 1:
                cy = (ys[j] + ys[j + 1]) / 2
                if inh((xs[i] + xs[i + 1]) / 2, cy):
                    i += 1
                    continue
                k = i + 1
                while k < len(xs) - 1 and not inh((xs[k] + xs[k + 1]) / 2, cy) and (xs[k + 1] - xs[i]) < 14:
                    k += 1
                x0, x1, y0, y1 = xs[i], xs[k], ys[j], ys[j + 1]
                f = [P(x0, y0, 0), P(x1, y0, 0), P(x1, y1, 0), P(x0, y1, 0)]
                b = [P(x1, y0, thick), P(x0, y0, thick), P(x0, y1, thick), P(x1, y1, thick)]
                if fl:
                    f = f[::-1]
                    b = b[::-1]
                s.quad(*f, m, scale=scale)
                s.quad(*b, m2, scale=scale)
                i = k
        for x0, y0, x1, y1 in list(holes) + [(0, 0, L, H)]:
            outer = (x0, y0, x1, y1) == (0, 0, L, H)
            cc = P((x0 + x1) / 2, (y0 + y1) / 2, thick / 2)
            for a, b in (
                ((x0, y0), (x1, y0)),
                ((x1, y0), (x1, y1)),
                ((x1, y1), (x0, y1)),
                ((x0, y1), (x0, y0)),
            ):
                if outer and not (a[1] == b[1] == H or ends and a[0] == b[0]):
                    continue  # wall ends coincide with neighbours
                if not outer and a[1] == b[1] == 0:
                    continue
                q = [P(*a, 0), P(*b, 0), P(*b, thick), P(*a, thick)]
                f = np.cross(q[1] - q[0], q[3] - q[0]) @ (cc - (q[0] + q[2]) / 2)
                if (f > 0) == outer:
                    q = q[::-1]
                s.quad(*q, rv)

    def mesh(s, obj_or_bm, m, xf=None, uvscale=1.0):
        """ingest a (bevelled/modified) Blender mesh authored in game space; vertex-lit, smooth normals kept"""
        bm = obj_or_bm
        me = bpy.data.meshes.new("t")
        bm.to_mesh(me)
        me.calc_loop_triangles()
        cn = [c.vector[:] for c in me.corner_normals]
        xf = Matrix.Identity(4) if xf is None else xf
        R = xf.to_3x3()
        for t in me.loop_triangles:
            p = [np.array(xf @ me.vertices[v].co) for v in t.vertices]
            n = [np.array((R @ Vector(cn[l])).normalized()) for l in t.loops]
            s.quad(p[0], p[1], p[2], p[2], m, n=n + [n[2]], lm=False, scale=uvscale)
        bpy.data.meshes.remove(me)


def bevel_box(size, b=0.01, seg=2):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=b, segments=seg, profile=0.6, affect="EDGES")
    for f in bm.faces:
        f.smooth = len(f.verts) == 4 and f.calc_area() < max(size) * b * 4
    return bm


def rotY(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])


def rotX(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])


def rotZ(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])


# ---------------------------------------------------------------- lightmap packing
def pack(g, size, weight, pad=3):
    P = np.array(g.P)
    idx = np.nonzero(np.array(g.K) == 1)[0]
    w = np.maximum(
        np.linalg.norm(P[idx, 1] - P[idx, 0], axis=1), np.linalg.norm(P[idx, 2] - P[idx, 3], axis=1)
    )
    h = np.maximum(
        np.linalg.norm(P[idx, 3] - P[idx, 0], axis=1), np.linalg.norm(P[idx, 2] - P[idx, 1], axis=1)
    )
    W = np.array([weight(g.mats[g.M[i]], P[i]) for i in idx])
    flip = h > w
    a = np.where(flip, h, w)
    b = np.where(flip, w, h)

    def attempt(d):
        A = np.maximum(2, np.ceil(a * d * W) + 1).astype(int)
        B = np.maximum(2, np.ceil(b * d * W) + 1).astype(int)
        A = np.minimum(A, size - 2 * pad)
        B = np.minimum(B, size - 2 * pad)
        o = np.lexsort((-A, -B))
        shelves = []
        y = 0
        out = np.zeros((len(idx), 4), int)
        for i in o:
            ww, hh = A[i] + pad, B[i] + pad
            hit = None
            for sh in shelves[-60:]:
                if sh[2] + ww <= size - pad and hh <= sh[1]:
                    hit = sh
                    break
            if hit is None:
                if y + hh > size - pad:
                    return None
                hit = [y, hh, pad]
                shelves.append(hit)
                y += hh
            out[i] = (hit[2], hit[0] + pad, A[i], B[i])
            hit[2] += ww
        return out

    lo, hi = 0.5, 200.0
    best = None
    for _ in range(14):
        m = math.sqrt(lo * hi)
        r = attempt(m)
        if r is None:
            hi = m
        else:
            lo = m
            best = r
    uv = np.zeros((len(P), 4, 2))
    x, y, A, B = best.T
    x0 = (x + 0.5) / size
    x1 = (x + A - 0.5) / size
    y0 = (y + 0.5) / size
    y1 = (y + B - 0.5) / size
    n = np.stack(
        [np.stack([x0, y0], 1), np.stack([x1, y0], 1), np.stack([x1, y1], 1), np.stack([x0, y1], 1)], 1
    )
    f = np.stack(
        [np.stack([x0, y1], 1), np.stack([x0, y0], 1), np.stack([x1, y0], 1), np.stack([x1, y1], 1)], 1
    )
    uv[idx] = np.where(flip[:, None, None], f, n)
    print(f"LM {size}: {len(idx)} charts, {lo:.1f} px/m", flush=True)
    return uv


def to_object(g, sel, name, mats, uv1=None):
    P = np.array(g.P)[sel]
    tri = np.all(np.abs(P[:, 2] - P[:, 3]) < 1e-9, axis=1)
    n = len(P)
    tot = np.where(tri, 3, 4)
    keep = np.ones((n, 4), bool)
    keep[tri, 3] = False
    co = P.reshape(-1, 3)[keep.reshape(-1)]
    co = np.stack([co[:, 0], -co[:, 2], co[:, 1]], 1)
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(co))
    me.vertices.foreach_set("co", co.ravel())
    me.loops.add(len(co))
    me.loops.foreach_set("vertex_index", np.arange(len(co)))
    me.polygons.add(n)
    st = np.concatenate([[0], np.cumsum(tot)[:-1]])
    me.polygons.foreach_set("loop_start", st)
    used = sorted(set(np.array(g.M)[sel]))
    rm = {m: i for i, m in enumerate(used)}
    for m in used:
        me.materials.append(mats[g.mats[m]])
    me.polygons.foreach_set("material_index", [rm[m] for m in np.array(g.M)[sel]])
    me.update(calc_edges=True)
    me.validate()
    for nm, arr in (("UVMap", np.array(g.U)[sel]), ("LM", None if uv1 is None else uv1[sel])):
        if arr is None:
            continue
        l = me.uv_layers.new(name=nm)
        l.data.foreach_set("uv", arr.reshape(-1, 2)[keep.reshape(-1)].ravel())
    if uv1 is not None:
        me.uv_layers["LM"].active = True
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob, keep


def simple_mat(name, col, emit=None, rough=0.8, metal=0.0, alpha=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    o = nt.nodes.new("ShaderNodeOutputMaterial")
    if emit is not None:
        b = nt.nodes.new("ShaderNodeEmission")
        b.inputs[0].default_value = (*col, 1)
        b.inputs[1].default_value = emit
    else:
        b = nt.nodes.new("ShaderNodeBsdfDiffuse")
        b.inputs[0].default_value = (*col, 1)
    nt.links.new(b.outputs[0], o.inputs[0])
    return m


def setup_cycles(samples):
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    p = bpy.context.preferences.addons["cycles"].preferences
    p.compute_device_type = "HIP"
    p.get_devices()
    for d in p.devices:
        d.use = d.type == "HIP"
    s.cycles.device = "GPU"
    s.cycles.samples = samples
    s.cycles.use_denoising = False
    s.cycles.max_bounces = 8
    s.cycles.diffuse_bounces = 6
    s.cycles.sample_clamp_indirect = 20
    s.render.threads_mode = "FIXED"
    s.render.threads = 10
    return s


def bake(g, uv1, mats, size, samples, out, vsamples=None):
    K = np.array(g.K)
    s = setup_cycles(samples)
    b = s.render.bake
    b.use_pass_direct = True
    b.use_pass_indirect = True
    b.use_pass_color = False
    b.margin = 4
    b.margin_type = "EXTEND"
    b.max_ray_distance = 0
    # vertex-lit quads: each gets 2x2 inset texels in a private atlas, read back as its four corners
    vi = np.nonzero(K == 0)[0]
    vs = int(math.ceil(math.sqrt(len(vi)))) * 4
    cx = (np.arange(len(vi)) % (vs // 4)) * 4 + 1
    cy = (np.arange(len(vi)) // (vs // 4)) * 4 + 1
    a, b_ = 0.2857, 1.7143
    uvv = np.zeros((len(K), 4, 2))
    uvv[vi] = (
        np.stack(
            [
                np.stack([cx + a, cy + a], 1),
                np.stack([cx + b_, cy + a], 1),
                np.stack([cx + b_, cy + b_], 1),
                np.stack([cx + a, cy + b_], 1),
            ],
            1,
        )
        / vs
    )
    lo, _ = to_object(g, np.nonzero(K == 1)[0], "LMOBJ", mats, uv1)
    vo, vk = to_object(g, vi, "VCOBJ", mats, uvv)
    img = bpy.data.images.new("LMIMG", size, size, alpha=False, float_buffer=True)
    img.colorspace_settings.name = "Non-Color"
    vimg = bpy.data.images.new("VCIMG", vs, vs, alpha=False, float_buffer=True)
    vimg.colorspace_settings.name = "Non-Color"
    b.margin = 0

    def go(o, im):
        for m in o.data.materials:
            nt = m.node_tree
            n = nt.nodes.get("BAKE") or nt.nodes.new("ShaderNodeTexImage")
            n.name = "BAKE"
            n.image = im
            nt.nodes.active = n
            n.select = True
        bpy.ops.object.select_all(action="DESELECT")
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        b.target = "IMAGE_TEXTURES"
        t = time.time()
        bpy.ops.object.bake(type="DIFFUSE")
        print("BAKE", o.name, round(time.time() - t, 1), "s", flush=True)

    raw = out + "_lmraw.npy"
    if "vconly" in sys.argv and os.path.exists(raw):
        px = np.load(raw)
    else:
        b.margin = 4
        go(lo, img)
        px = np.empty(size * size * 4, np.float32)
        img.pixels.foreach_get(px)
        px = px.reshape(size, size, 4)[:, :, :3].copy()
        np.save(raw, px)
    b.margin = 0
    s.cycles.samples = vsamples or samples
    go(vo, vimg)
    c = np.empty(vs * vs * 4, np.float32)
    vimg.pixels.foreach_get(c)
    c = c.reshape(vs, vs, 4)[:, :, :3]
    full = np.stack([c[cy, cx], c[cy, cx + 1], c[cy + 1, cx + 1], c[cy + 1, cx]], 1)
    t = ~vk[:, 3]
    full[t, 3] = full[t, 2]
    vl = np.zeros((len(K), 4, 3), np.float32)
    # share light between coincident corners with the same facing: removes sampling speckle, keeps edges
    PP = np.round(np.array(g.P)[vi].reshape(-1, 3) / 0.002).astype(np.int64)
    NN = np.round(np.array(g.N)[vi].reshape(-1, 3) * 2).astype(np.int64)
    _, iv = np.unique(np.concatenate([PP, NN], 1), axis=0, return_inverse=True)
    iv = iv.reshape(-1)
    F = full.reshape(-1, 3)
    w = (F.max(1) > 1e-5).astype(np.float64) + 1e-6
    cn = np.bincount(iv, w)
    av = np.stack([np.bincount(iv, w * F[:, k]) / cn for k in range(3)], 1)
    full = av[iv].reshape(-1, 4, 3).astype(np.float32)
    vl[vi] = full
    print(
        "VC black",
        round(float((full[:, :, 1] < 1e-4).mean()) * 100, 1),
        "% mean",
        round(float(full.mean()), 3),
        flush=True,
    )
    return px, vl, (lo, vo)


def denoise(px):
    """OIDN through the compositor when available"""
    try:
        import OpenImageDenoise  # noqa
    except Exception:
        pass
    from numpy.lib.stride_tricks import sliding_window_view as sw

    k = np.array([1, 4, 6, 4, 1], np.float32) / 16
    lg = np.log(px + 1e-3)
    r = np.zeros_like(px)
    W = np.zeros(px.shape[:2], np.float32)
    base = lg.mean(2)
    pb = np.pad(base, 4, mode="edge")
    pp = np.pad(lg, ((4, 4), (4, 4), (0, 0)), mode="edge")
    H, Wd = base.shape
    sm = np.zeros_like(base)
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            sm += pb[4 + dy : 4 + dy + H, 4 + dx : 4 + dx + Wd] / 9
    ps = np.pad(sm, 4, mode="edge")
    for dy in range(-4, 5):
        for dx in range(-4, 5):
            w = np.exp(
                -(dx * dx + dy * dy) / 9.0
                - ((ps[4 + dy : 4 + dy + H, 4 + dx : 4 + dx + Wd] - sm) / 0.07) ** 2
            )
            r += pp[4 + dy : 4 + dy + H, 4 + dx : 4 + dx + Wd] * w[..., None]
            W += w
    return np.maximum(np.exp(r / W[..., None]) - 1e-3, 0)


# ---------------------------------------------------------------- export
def rgb9e5(c):
    c = np.clip(c, 0, 65408.0)
    mx = c.max(-1)
    e = np.maximum(-16, np.floor(np.log2(np.maximum(mx, 1e-20)))) + 16
    d = 2.0 ** (e - 24)
    mm = np.floor(mx / d + 0.5)
    e = np.where(mm == 512, e + 1, e)
    d = 2.0 ** (e - 24)
    q = np.floor(c / d[..., None] + 0.5).astype(np.uint32)
    return q[..., 0] | (q[..., 1] << 9) | (q[..., 2] << 18) | (e.astype(np.uint32) << 27)


def export(g, uv1, vl, lm, path, cell, meta):
    P = np.array(g.P, np.float32)
    N = np.array(g.N, np.float32)
    U = np.array(g.U, np.float32)
    M = np.array(g.M)
    K = np.array(g.K)
    C = np.array(g.C)
    cen = P.mean(1)
    ck = np.floor(cen[:, [0, 2]] / cell).astype(int)
    blob = bytearray()
    ms = []

    def put(a):
        while len(blob) % 4:
            blob.append(0)
        o = len(blob)
        blob.extend(a.tobytes())
        return o

    key = np.stack([M, K, ck[:, 0], ck[:, 1]], 1)
    uq, inv = np.unique(key, axis=0, return_inverse=True)
    inv = inv.reshape(-1)
    for i, k in enumerate(uq):
        s = np.nonzero(inv == i)[0]
        n = len(s)
        tri = np.all(P[s, 2] == P[s, 3], axis=1)
        b = np.arange(n)[:, None] * 4
        f = np.concatenate([(b + [0, 1, 2]).ravel(), (b[~tri] + [0, 2, 3]).ravel()]).astype(np.uint32)
        u = U[s]
        u = u - np.floor(u.reshape(-1, 2).min(0))
        e = dict(
            mat=g.mats[k[0]],
            lm=int(k[1]),
            nv=n * 4,
            ni=len(f),
            pos=put(P[s]),
            nor=put(
                np.round(
                    np.clip(np.concatenate([N[s], np.zeros((n, 4, 1), np.float32)], 2), -1, 1) * 127
                ).astype(np.int8)
            ),
            uv=put(u.astype(np.float32)),
            idx=put(f),
        )
        if k[1]:
            e["uv1"] = put(np.round(uv1[s] * 65535).astype(np.uint16))
        else:
            e["light"] = put(rgb9e5(np.maximum(vl[s], 0)).astype(np.uint32))
        ms.append(e)
    cs = np.nonzero(C == 1)[0]
    tri = np.all(P[cs, 2] == P[cs, 3], axis=1)
    T = np.concatenate([P[cs][:, [0, 1, 2]], P[cs][~tri][:, [0, 2, 3]]]).astype(np.float32)
    col = dict(off=put(T), n=len(T))
    ent = dict(meshes=ms, collider=col, **meta)
    if lm is not None:
        ent["lightmap"] = dict(off=put(rgb9e5(lm)), size=lm.shape[0])
    open(path + ".bin", "wb").write(blob)
    json.dump(ent, open(path + ".json", "w"))
    print(f"EXPORT {len(P)} quads, {len(ms)} meshes, {len(blob)/1e6:.1f} MB", flush=True)


def pano(pos, path, w=1024, samples=128, world=None):
    s = setup_cycles(samples)
    s.cycles.use_denoising = True
    try:
        s.cycles.denoiser = "OPENIMAGEDENOISE"
    except Exception as e:
        print("denoiser", e)
    cd = bpy.data.cameras.new("pc")
    c = bpy.data.objects.new("pc", cd)
    s.collection.objects.link(c)
    cd.type = "PANO"
    try:
        cd.panorama_type = "EQUIRECTANGULAR"
    except Exception:
        cd.cycles.panorama_type = "EQUIRECTANGULAR"
    c.location = (pos[0], -pos[2], pos[1])
    c.rotation_euler = (math.pi / 2, 0, 0)
    s.camera = c
    s.render.resolution_x = w
    s.render.resolution_y = w // 2
    s.render.resolution_percentage = 100
    s.render.image_settings.file_format = "HDR"
    s.render.filepath = path
    s.view_settings.view_transform = (
        "Raw"
        if "Raw" in [i.identifier for i in s.view_settings.bl_rna.properties["view_transform"].enum_items]
        else "Standard"
    )
    t = time.time()
    bpy.ops.render.render(write_still=True)
    print("PANO", path, round(time.time() - t, 1), "s", flush=True)


def preview(pos, look, path, fov=75, res=(1280, 853), samples=64, exposure=0.0):
    s = setup_cycles(samples)
    s.cycles.use_denoising = True
    cd = bpy.data.cameras.new("pv")
    c = bpy.data.objects.new("pv", cd)
    s.collection.objects.link(c)
    a = Vector((pos[0], -pos[2], pos[1]))
    b = Vector((look[0], -look[2], look[1]))
    c.location = a
    c.rotation_euler = (b - a).to_track_quat("-Z", "Y").to_euler()
    cd.angle = math.radians(fov)
    cd.clip_end = 5000
    s.camera = c
    s.render.resolution_x, s.render.resolution_y = res
    s.render.resolution_percentage = 100
    s.render.image_settings.file_format = "PNG"
    s.view_settings.view_transform = "AgX"
    s.view_settings.exposure = exposure
    s.render.filepath = path
    t = time.time()
    bpy.ops.render.render(write_still=True)
    print("PREVIEW", path, round(time.time() - t, 1), "s", flush=True)
