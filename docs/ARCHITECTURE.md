# Architecture

The game is plain JavaScript modules served as static files. There is no build step: `index.html` maps `three` and `three-mesh-bvh` to the copies in `game/lib`.

| Module                         | Responsibility                                      |
| ------------------------------ | --------------------------------------------------- |
| `main.js`                      | Game loop, flights, progress, cameras, settings     |
| `input.js`                     | Keyboard, gamepad and radio to stick values         |
| `fc.js`                        | Flight controller                                   |
| `physics.js`, `rotor.js`       | Quad dynamics and rotor aerodynamics                |
| `world.js`                     | Map loading, materials, lighting, collision         |
| `maps.js`, `albedo.js`         | Material and look settings for each map             |
| `scenery.js`                   | Hills, town, river, sky and plants                  |
| `gates.js`, `courses.js`       | Obstacles and flight definitions                    |
| `post.js`                      | Lens, motion blur, exposure and video link          |
| `audio.js`, `synth-worklet.js` | Mixer and sound synthesis                           |
| `ui.js`                        | Menus, introduction, calibration, on-screen display |

## One frame

1. `Input.poll` turns the active device into stick values.
2. The physics runs as many 0.25 ms steps as the frame needs. Each step calls the flight controller.
3. The game checks gates and crashes, then updates link quality from distance and walls.
4. `world.js` materials shade the scene, and `post.js` turns it into the camera picture.
5. Motor speeds go to the audio worklet.

`physics.js`, `rotor.js`, `fc.js` and `courses.js` do not touch the browser, so the tests run them directly in Node.

## Adding a flight

Add an entry to `COURSES` in `game/js/courses.js` with a map, spawn, gates, steps and medal times. `npm test` checks its structure. To let the autopilot fly it:

```bash
node tools/headless.mjs flight "your-course-id"
```
