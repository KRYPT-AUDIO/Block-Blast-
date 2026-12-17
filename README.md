# Emberline

A tile-fitting puzzle in plain HTML5 / CSS / vanilla ES modules. No build step, no dependencies, no remote assets.

## Run
ES modules need http(s), not `file://`. From this folder:

    python3 -m http.server 8000      # then open http://localhost:8000
    # or: npx serve .

When served over http(s) the game also registers a service worker, so it works offline and can be installed as an app.

## Features
- 10×10 board, 3-piece tray, rows and columns clear together; streak multiplier and clean-sweep bonus.
- **Autosave/resume:** the game (including undo history) is restored after a reload; invalid saves are ignored.
- **Undo:** 3 per game, also right after game over. **Hint:** previews a good move.
- **Daily challenge:** same pieces for everyone each (local) day, with its own best score.
- **Statistics**, light/dark/auto **theme**, sound toggle, pause menu, reduced-motion support.

## Controls
- Drag a tray piece onto the board, or select it (tap/click) and click the board; on touch, tap to preview and tap the preview again.
- Keyboard: 1/2/3 select, arrows move, Enter/Space place, Esc cancel, Z undo, H hint, P pause, M sound.

## Test
    node tests/logic.test.mjs        # rules, scoring, undo, save/restore, daily seed, storage (Node 18+)
    node tests/simulate.mjs 200      # difficulty simulator: greedy bot vs random bot

## Layout
    index.html  styles.css  manifest.webmanifest  sw.js  favicon.svg
    src/main.js game.js board.js pieces.js render.js input.js storage.js audio.js rng.js hint.js
    tests/logic.test.mjs  tests/simulate.mjs
