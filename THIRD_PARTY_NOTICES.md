# Third-party notices

## Included in this repository

| Component                                                             | Version | Licence                              | Location                                 |
| --------------------------------------------------------------------- | ------- | ------------------------------------ | ---------------------------------------- |
| [three.js](https://github.com/mrdoob/three.js), including `HDRLoader` | 0.188   | [MIT](game/lib/LICENSE-three.txt)    | `game/lib`                               |
| [three-mesh-bvh](https://github.com/gkjohnson/three-mesh-bvh)         | 0.10.1  | [MIT](game/lib/LICENSE-bvh.txt)      | `game/lib/bvh.js`                        |
| Textures and skies from [Poly Haven](https://polyhaven.com)           |         | [CC0](https://polyhaven.com/license) | `game/assets/tex`, `game/assets/sky.hdr` |

The exact Poly Haven asset names are listed in [`tools/fetch-assets.mjs`](tools/fetch-assets.mjs). Files in `game/assets/tex` were resized, and some masks were painted by [`tools/textures.py`](tools/textures.py).

## Reference

The flight controller in `game/js/fc.js` is a JavaScript reimplementation modelled on the control loop, constants and default tuning of [Betaflight](https://github.com/betaflight/betaflight), which is licensed under GPL-3.0-or-later. This project uses the same licence for that reason. It is not affiliated with or endorsed by Betaflight.
