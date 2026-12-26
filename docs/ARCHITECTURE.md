# Architecture

The game is plain JavaScript modules served as static files. There is no build step: `index.html` maps `three` and `three-mesh-bvh` to the copies in `game/lib`.

| Module                         | Responsibility                                      |
| ------------------------------ | --------------------------------------------------- |
| `main.js`                      | Game loop, flights, progress, cameras, settings     |
| `mapload.js`                   | Builds a map and prepares the graphics card         |
| `input.js`                     | Keyboard, gamepad and radio to stick values         |
| `fc.js`                        | Flight controller                                   |
| `physics.js`, `rotor.js`       | Quad dynamics and rotor aerodynamics                |
| `world.js`                     | File loading, materials, lighting, collision        |
| `maps.js`, `albedo.js`         | Material and look settings for each map             |
| `scenery.js`                   | Hills, town, river, sky and plants                  |
| `gates.js`, `courses.js`       | Obstacles and flight definitions                    |
| `post.js`                      | Lens, motion blur, exposure and video link          |
| `audio.js`, `synth-worklet.js` | Mixer and sound synthesis                           |
| `ui.js`                        | Menus, introduction, calibration, on-screen display |
| `storage.js`                   | Settings and best times in the browser              |
| `devhook.js`                   | Starts a check from `game/dev` with `?dev=`         |

## One frame

1. `Input.poll` turns the active device into stick values.
2. The physics runs as many 0.25 ms steps as the frame needs, at most 50 ms of flight. Each step calls the flight controller. The race clock counts only the simulated time.
3. The game checks gates and crashes, then updates link quality from distance and walls.
4. `world.js` materials shade the scene, and `post.js` turns it into the camera picture.
5. Motor speeds go to the audio worklet.

`physics.js`, `rotor.js`, `fc.js` and `courses.js` do not touch the browser, so the tests run them directly in Node. The input, sound and server tests replace the few browser functions they need.

## Game states

| State   | Meaning                                                              |
| ------- | -------------------------------------------------------------------- |
| `menu`  | Title, courses, loading and settings, with a slow camera in the hall |
| `fly`   | Physics, sound and on-screen display run                             |
| `pause` | The last picture stays and is only drawn again after a change        |
| `over`  | The result of a finished flight is shown                             |

The button marked `data-back` in a menu is what `Escape` and the gamepad's B button press.

## Loading a map

A map is built once and kept. While the loading bar is shown, `mapload.js` compiles all shaders, uploads every texture and mesh and renders one small picture, so nothing is left to do in the first seconds of a flight. After the upload the copies in main memory are released.

If the graphics card cannot hold 48 frames per second, the game lowers the resolution in steps, down to half. It raises it again when there is time to spare, and leaves it alone when the processor or the display is the limit.

## Adding a flight

Add an entry to `COURSES` in `game/js/courses.js` with a map, spawn, gates, steps and medal times. `npm test` checks its structure. To let the autopilot fly it:

```bash
node tools/headless.mjs flight "your-course-id"
```
