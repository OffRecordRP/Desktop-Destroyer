# Wreckspace

A modern desktop destroyer for Windows. It lays a see-through fullscreen layer over your live desktop, so videos
keep playing and clocks keep ticking under the cracks, and lets you wreck it. Your real desktop, files and windows
are never touched: press **Esc** and everything is exactly as it was.

### [⬇ Download Wreckspace.exe (Windows, portable, no install)](https://github.com/OffRecordRP/Desktop-Destroyer/releases/latest/download/Wreckspace.exe)

Double-click it to play. Windows SmartScreen may warn because the exe is not code-signed: choose **More info**,
then **Run anyway**.

## Tools

| Key | Tool | What it does |
| --- | --- | --- |
| P | People | Drop little stick figures. They walk along window edges, fall through holes you cut, panic, and talk. Grab one to throw it. Right-click drops a crowd. |
| 1 | Hammer | Cracks the glass. Hit the same spot again and again to punch the pieces out. |
| 2 | Machine gun | Hold to fire. Bullet holes, sparks, recoil spread, and brass casings that pile up on the floor. |
| 3 | Flamethrower | Hold to scorch. Linger and the screen burns through with glowing edges. Sets people on fire. |
| 4 | Chainsaw | Hold and drag to cut the screen open. Cuts through people too. |
| 5 | Laser | Hold and sweep to slice molten lines. |
| 6 | Spray paint | Hold to spray, paint runs and drips. Scroll or right-click to change colour. Paints people. |
| 7 | Stamp | Stamps a verdict on whatever is under it. |
| 8 | Termites | Release a colony that eats the screen. |
| 9 | Explosives | Click for a timed charge, right-click for a remote one, **Space** detonates remotes. Real debris physics, chain reactions. |
| 0 | Shatter | The finale. The whole screen breaks away. |

**R** restores the desktop, **S** saves a screenshot to `Pictures\Wreckspace`, **M** mutes, **Tab** hides the dock
(it also tucks itself away while you play; move to the bottom edge to bring it back), **Esc** quits.

Gore warning: people bleed, break apart and splat. It is cartoon stick-figure gore, but there is a lot of it.

## Run it

Download `Wreckspace.exe` from the [latest release](https://github.com/OffRecordRP/Desktop-Destroyer/releases/latest) (portable, no install) and double-click it.

From source (Node 20+):

```
npm install
node node_modules/electron/install.js
npm start
```

Build the portable exe with `npm run dist` (output in `dist\`).

## Self-test

`electron . --selftest=<folder> --fake` runs every tool against a drawn stand-in desktop in a hidden offscreen
window, checks the results (holes cut, debris settled, people killed, sound levels) and saves frames to the folder.
Leave out `--fake` to run it against a real capture of your screen.

## Notes

- Only the primary monitor is covered.
- Live mode needs Windows 10 2004 or newer. Start with `--snapshot` to wreck a still screenshot instead.
- Sounds are real recordings (CC0, public domain and CC BY). Credits: glass breaking by Gravity Sound,
  rubber stamp by Subhashish Panigrahi, blowtorch and forge fire by Work With Sounds (Werstas, La Fonderie),
  impacts by Kenney. Full list in `sources.txt`.
- MIT licence.
