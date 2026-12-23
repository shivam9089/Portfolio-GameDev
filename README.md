# Shivam Rathore, game developer portfolio

A playable portfolio in plain HTML, CSS and JavaScript with Three.js from a CDN. There is no build step.

- `index.html`, `style.css`: content and layout
- `js/cast.js`: toon materials, the hero, enemies, boss and particles
- `js/world.js`: the scroll world (islands, camera, coins, hidden bugs, debug view)
- `js/fight.js`: the playable wave game and boss
- `js/labs.js`: memory cards, enemy AI, event bus, prefab export, skill tree
- `js/sfx.js`: synthesised sound and music
- `js/ui.js`: HUD, achievements, skins, dialogs
- `play/`: the Unity WebGL build of Arena, loaded only when a visitor presses Play

## Run locally

    python3 -m http.server 5180

Then open http://localhost:5180. Opening the file directly won't work, because ES modules need a server.
