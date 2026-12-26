import os
from PIL import Image
import numpy as np

os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
os.makedirs("blender/out", exist_ok=True)
d = "game/assets/tex/"
L = lambda c: np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
for f in sorted(os.listdir(d)):
    if f.endswith("_diff.jpg"):
        a = L(np.asarray(Image.open(d + f).resize((64, 64)), float) / 255)
        r = np.asarray(Image.open(d + f.replace("diff", "arm")).resize((32, 32)), float) / 255
        print(
            f[:-9].ljust(28),
            "lin albedo",
            a.mean((0, 1)).round(3),
            "rough",
            r[..., 1].mean().round(2),
            "metal",
            r[..., 2].mean().round(2),
            "ao",
            r[..., 0].mean().round(2),
        )
m = np.asarray(Image.open(d + "hall_floor_mask.png").resize((64, 64)), float) / 255
print("floor mask", m.mean((0, 1)))
s = [
    Image.open(d + n + "_diff.jpg").resize((330, 330))
    for n in (
        "dirty_concrete",
        "rusty_metal_04",
        "concrete_block_wall",
        "factory_brick",
        "concrete_floor_worn_001",
        "rusty_metal_02",
        "green_metal_rust",
        "box_profile_metal_sheet",
    )
]
o = Image.new("RGB", (1320, 660))
[o.paste(x, (i % 4 * 330, i // 4 * 330)) for i, x in enumerate(s)]
o.save("blender/out/sheet.png")
