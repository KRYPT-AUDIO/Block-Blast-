# Emberline

A tile-fitting puzzle in plain HTML5 / CSS / vanilla ES modules. No build step, no dependencies, no remote assets.

## Run
ES modules need http(s), not `file://`. From this folder:

    python3 -m http.server 8000      # then open http://localhost:8000
    # or: npx serve .

## Test
    node tests/logic.test.mjs        # board / pieces / scoring / storage logic (Node 18+)

## Controls
- Drag a tray piece onto the board, or select it (tap/click) and click the board; on touch, tap to preview and tap the preview again.
- Keyboard: 1/2/3 select, arrows move, Enter/Space place, Esc cancel, P pause, M sound.

## Layout
index.html, styles.css, favicon.svg, src/{main,game,board,pieces,render,input,storage,audio}.js, tests/logic.test.mjs
