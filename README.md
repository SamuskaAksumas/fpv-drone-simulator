# FPV Drone Simulator

[![CI](https://github.com/SamuskaAksumas/fpv-drone-simulator/actions/workflows/ci.yml/badge.svg)](https://github.com/SamuskaAksumas/fpv-drone-simulator/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-GPL--3.0--or--later-blue.svg)](LICENSE)

**Werkhalle FPV** is a drone simulator that runs in the browser. Learn to fly a 5-inch quad in a training hall, then take it through an abandoned steelworks.

![Training hall with pop-up gates](docs/images/training-hall.jpg)
![Abandoned steelworks](docs/images/steelworks.jpg)

## Features

- **Flight model at 4 kHz:** battery sag, motors, blade-element rotors, propwash, ground effect and drag
- **Betaflight-style flight controller** with Actual Rates and four modes: altitude hold, angle, horizon and acro
- **Flight school:** a five-page introduction and 13 flights in the hall, from the first hover to power loops and a race
- **Steelworks:** 6 flights through conveyors, a powerhouse, a 66 m chimney and a blast furnace
- **Video link:** fisheye lens, rolling shutter and motion blur, with digital or analog signal loss behind concrete
- **Sound generated live** from motor speed and airflow
- Radio transmitter (USB joystick mode), gamepad or keyboard

## Quick start

You need [Node.js](https://nodejs.org) 14.14 or newer, [Git LFS](https://git-lfs.com), and Chrome or Edge with a dedicated graphics card.

```bash
git lfs install
git clone https://github.com/SamuskaAksumas/fpv-drone-simulator.git
cd fpv-drone-simulator
npm start
```

Then open <http://localhost:8137>. On Windows you can double-click `start.bat` instead. There is nothing to install or build.

> The maps are stored with Git LFS. "Download ZIP" on GitHub may contain placeholders instead of the maps, so clone the repository.

## Controls

| Key             | Action                                    |
| --------------- | ----------------------------------------- |
| `Space`         | Arm or disarm the motors                  |
| `W` `S`         | Throttle                                  |
| `A` `D`         | Yaw                                       |
| Arrow keys      | Pitch and roll                            |
| `Shift` + arrow | Full stick: flips and rolls in every mode |
| `M` / `C` / `V` | Flight mode / camera / video link         |
| `R` / `T`       | Restart / flip over after a crash         |
| `H` / `Esc`     | Help / pause                              |

A real radio gives the closest feel. See [Controls](docs/CONTROLS.md) for setup, flight modes and how to fly a flip.

## Documentation

- [Controls and flight modes](docs/CONTROLS.md)
- [Flight model and how it was checked](docs/PHYSICS.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Maps, textures and the Blender pipeline](docs/ASSETS.md)
- [Contributing](CONTRIBUTING.md) and [Changelog](CHANGELOG.md)

## Project structure

```
game/            The game, served as static files
  js/            Simulation, rendering, sound and menus
  dev/           Scripts for automatic checks in a headless browser
  assets/        Baked maps, skies and textures
  lib/           Vendored three.js and three-mesh-bvh
blender/         Python scripts that model and light-bake the maps
tools/           Local server, headless runner, physics report, texture tools
tests/           Automated tests (npm test)
docs/            Documentation
```

## Known limits

- Physical radios and gamepads have not been tested yet, only a simulated gamepad.
- Only the motor and thrust figures are compared with published bench data.
- Safari and Firefox are untested.

## License

Copyright (C) 2026 SamuskaAksumas

This program is free software under the [GNU General Public License](LICENSE), version 3 or any later version. It comes without any warranty. Third-party components are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
