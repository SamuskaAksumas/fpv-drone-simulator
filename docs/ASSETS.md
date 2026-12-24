# Maps, textures and the Blender pipeline

You only need this to change a map or texture. The finished files are in `game/assets`.

## Requirements

- Blender 5.x with a GPU that Cycles supports
- Python 3 with `numpy`, `scipy` and `Pillow`

## Rebuild

Run these from the repository root:

```bash
npm run fetch-assets
python tools/textures.py
blender -b --factory-startup -P blender/hall.py
blender -b --factory-startup -P blender/steel.py
blender -b --factory-startup -P blender/drone.py
```

`fetch-assets` downloads about 270 MB from Poly Haven into `assets_src/`, which Git ignores.

Options go after `--`:

- `quick` makes a fast preview bake.
- `vconly` reuses the last lightmap and rebuilds the rest. It needs the raw lightmap from an earlier full bake on the same computer.

## How it fits together

- The Blender scripts build the geometry in code, bake light with Cycles and write `.bin` and `.json` files.
- `maps.js` assigns photo-scanned materials to the names used in those files.
- `.bin` and `.hdr` files are stored with Git LFS.
