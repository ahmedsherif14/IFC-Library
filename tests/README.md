# Local tests

The app runs headless from a copy of this repo once `lib/` is filled (it is not in the repo).

```
tests/setup-lib.sh                                  # once: three, OrbitControls, web-ifc, fflate from npm into lib/
node tests/sections-smoke.js path/to/model.ifc      # Sections: add, rows, move, rotate, right-click, options, cut faces, box, undo, face pick, reload
```

Each script serves the repo itself, opens the model with the file picker, prints PASS / FAIL lines and exits 1 on
any failure or page error. They need Playwright with Chromium (`require('playwright')`). The app runs as one module, so
the scripts add `window.__ev` to the served loader to read its state; nothing in the app changes.
