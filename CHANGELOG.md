# Changelog

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org).

## [Unreleased]

### Added

- Gamepad navigation in all menus
- The game pauses when the active controller is unplugged
- A readable message when the game is opened without its server, when WebGL is missing, or when map files are missing
- Tests for input, sound and the local server, and a browser check that covers the bugs fixed below

### Changed

- Maps are fully prepared while loading. The steelworks used to freeze for almost three seconds at the start of a flight
- Less than half the memory use, because textures and meshes are no longer kept twice
- The flight model and the sound need about a fifth less processor time and no longer create garbage in every step
- The automatic resolution goes back up when there is time to spare, and stays at full size when lowering it does not help
- The browser keeps the game files, so later starts do not transfer them again
- `start.bat` opens the browser once the server is ready
- The figure eight crosses the middle twice per lap, as the shape requires

### Fixed

- Controls: an idle radio blocked the keyboard, mouse steering stayed on after it was switched off, and browser shortcuts such as `Ctrl+R` restarted the flight
- Flight: leaving altitude hold cut the throttle, the quad could not be armed again after disarming in the air, altitude hold kept the motors running after landing on a raised surface, and steady wind counted twice in the quad's own downwash
- Races: the clock ran ahead on slow frames, and pausing right after the last gate lost the result
- Menus: `Escape` could resume a finished flight, **Back** did not stop a flight that was loading, and settings opened from the title returned to the pause menu
- Picture: changing a setting while paused cleared it, and motion blur ignored the flatter camera of the early lessons
- Memory grew with every restart
- Blocked browser storage stopped the game
- A malformed address stopped the local server

### Removed

- Eight unused texture sets (22 MB)

## [1.0.0] - 2026-12-24

### Added

- Training hall with 13 flights and steelworks with 6 flights
- 4 kHz flight model with a Betaflight-style flight controller
- Altitude hold, angle, horizon and acro modes, with a flip switch for the self-level modes
- Keyboard, gamepad and radio input with calibration
- Digital and analog video link, fisheye lens and motion blur
- Synthesized motor, propeller and wind sound
- Five-page introduction to FPV flying

### Changed

- Licence is now GPL-3.0-or-later instead of Apache-2.0, to match Betaflight, which the flight controller is modelled on
