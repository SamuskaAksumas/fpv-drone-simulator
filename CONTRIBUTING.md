# Contributing

Bug reports, ideas and pull requests are welcome.

## Setup

Follow the [quick start](README.md#quick-start). Then install the formatter and run the tests:

```bash
npm ci
npm test
```

## Code style

JavaScript is formatted with Prettier, Python with Black. CI checks both.

```bash
npm run format
pip install black==25.1.0
black blender tools
```

## Checks in a real browser

These start an invisible Chrome with a temporary profile and write pictures to `tools/out`. Set `CHROME` to the path of your browser if it is not in the default Windows location. Closing the browser afterwards currently works on Windows only.

```bash
node tools/headless.mjs flow            # menus, arming, pause, crash, finish
node tools/headless.mjs flips           # flips with real key events
node tools/headless.mjs flight "race"   # autopilot flies a course
node tools/headless.mjs looks hall+steel
```

## Pull requests

1. Create a branch from `main`.
2. Keep each pull request to one topic.
3. Run `npm run format` and `npm test`. For flight model changes, include the output of `npm run physics-report` from before and after.
4. Add a line to [CHANGELOG.md](CHANGELOG.md) under "Unreleased".

Contributions are licensed under the [GPL-3.0-or-later](LICENSE). Only add assets whose licence allows redistribution, and list them in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
