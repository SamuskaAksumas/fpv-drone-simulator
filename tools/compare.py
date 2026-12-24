# region-by-region comparison of a screenshot with a reference photo -> table + side-by-side image. Usage: python tools/compare.py photo.jpg screenshot.png out.png
import sys
from PIL import Image
import numpy as np

ref, shot, out = sys.argv[1:4]
a = Image.open(ref).convert("RGB")
b = Image.open(shot).convert("RGB")
w = b.width
h = round(w * a.height / a.width)
a = a.resize((w, h), Image.LANCZOS)
y = max(0, (b.height - h) // 2)
b = b.crop((0, y, w, min(b.height, y + h))).resize((w, h))
A, B = np.asarray(a, float), np.asarray(b, float)
print("rows top->bottom, cols left->right : photo / game luminance")
L = lambda x: x @ np.array([0.2126, 0.7152, 0.0722])
for r in range(4):
    row = []
    for c in range(6):
        s = np.s_[r * h // 4 : (r + 1) * h // 4, c * w // 6 : (c + 1) * w // 6]
        row.append(f"{L(A[s]).mean():3.0f}/{L(B[s]).mean():3.0f}")
    print("  ".join(row))
for n, X in (("photo", A), ("game", B)):
    l = L(X)
    m = X.mean((0, 1))
    g = l.mean(1)
    d = np.abs(np.diff(l, axis=1)).mean()
    print(
        n,
        "mean rgb",
        m.round(0),
        "std",
        l.std().round(1),
        "p5/50/95",
        np.percentile(l, [5, 50, 95]).round(0),
        "sat",
        (X.max(2) - X.min(2)).mean().round(1),
        "detail",
        d.round(2),
    )
o = Image.new("RGB", (w, h * 2 + 6))
o.paste(a, (0, 0))
o.paste(b, (0, h + 6))
o.save(out)
