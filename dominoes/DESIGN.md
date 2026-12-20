# Domino Rally: game design

A 3D domino-building toy for kids aged 6–10, made mainly for iPad. Kids build a domino run, knock it down, watch it fall, and press **Replay** to watch it again.

**Design rule: it always works.** Real dominoes are frustrating because one bump wrecks the build, and one misplaced piece stops the run. This game removes both problems. You can't knock anything over while building, and every domino is placed where it is sure to knock the next one over.

---

## 1. Core loop

```
 BUILD ──▶ PLAY (pick a starter, tap the first domino) ──▶ WATCH ──▶ 🎉 finish
   ▲                                                                   │
   └──────────────  "Build more"  ◀──── or ────▶  "Watch again" ───────┘
```

There are two big modes, switched with a toggle in the top-left corner: **🔨 Build** and **▶️ Play**.

| | Build mode | Play mode |
|---|---|---|
| Dominoes | Never fall, whatever you tap | Fall when pushed |
| One finger | Builds, draws or erases (depending on the tool) | Taps a domino to start the run, or drags to look around |
| Two fingers | Drag to pan, pinch to zoom, twist to turn | Same |

---

## 2. Building

### The glowing arrow
A pulsing yellow ring with an arrow always shows **where the next domino will go**. Every build tool grows the run from that arrow, so a kid never has to line pieces up by hand.

- **Tap a domino** to move the arrow there and keep building from it. Building from the middle of a run creates a **branch**.
- **➕ New line** clears the arrow. The next tap starts a separate run wherever you tap.
- **📍 Back** (the yellow button at the top of the camera buttons) flies the camera to the arrow, so you can carry on building after looking around. It turns the camera to look along the run, and looks down more steeply past tall tricks so they don't hide the arrow. If there's no arrow (after **➕ New line**), it goes to the last domino you placed and continues from there.
- **On a computer:** arrow keys / W A S D slide the view, Q / E turn, + / − zoom, F is the same as 📍, right-drag turns, and the scroll wheel zooms.

### Build tools
| Tool | What happens |
|---|---|
| ☝️ **1** | Adds one domino at the arrow, turned a little toward where you tapped. Tapping again and again steers the run into curves. |
| ✋ **5** / 🙌 **10** | Adds 5 or 10 dominoes in one tap, curving smoothly toward your finger. Good for long runs. **Steers around** other dominoes instead of cutting into them (see below). |
| ✏️ **Draw** | Drag a finger and dominoes pop up along the path in real time. Start on the arrow to continue the run, or anywhere else to start a new one. |
| ⭐ **Tricks** | Opens the trick picker (see below). Tapping then adds the trick at the arrow. |
| 🧽 **Erase** | Rub over dominoes to remove them. The run **heals itself**: the domino before the gap now knocks over the one after it. |
| ↩️ **Undo** | Undoes the last action (up to 40 steps). |

### "It always works": how the auto-alignment works
- Every new domino goes at exactly the right **spacing** (about half a domino's height) from the one before, facing along the run.
- Turns are **limited per domino**, so curves never get too sharp for the next domino to catch.
- Each domino stores a **link** to the domino(s) it knocks over, so the run is really a chain of links rather than loose physics. In Play mode a falling domino always triggers its next one, even after an erase leaves a big gap ("magic mode").
- **No crashing into your own build.** Every piece is recorded in an occupancy grid. Before each new domino is placed, the game tries the straight direction first, then gentler and sharper turns either way (up to about 35°). It looks 3 dominoes ahead so it doesn't steer into a dead end. If nothing fits, it stops and says "No room that way! 🚧 Try another direction". Rows of 10 curl around existing lines.
- Tricks are checked the same way: if a trick would overlap something, the game tries the mirror-image version, then says "No room for the trick here 🚧" and changes nothing.
- The fall itself is real geometry: each domino tips over its front edge until it touches the next one, then leans on it as that one falls. The fall therefore **looks** like real dominoes but can never fail.

### Tricks (⭐): 14 of them
| Trick | What it builds |
|---|---|
| 🪜 **Stairs** | Wooden steps that go up 5 levels and back down, with dominoes on each step |
| 🌉 **Bridge** | A ramp up, a flat deck and a ramp down, high enough for **another run to go underneath** |
| 🌀 **Spiral** | A spiral that winds inward |
| ⭕ **Ring** | The run splits into two halves that go around a circle and meet again on the other side |
| 〰️ **Wiggle** | A snake-like zigzag |
| ❤️ **Heart** | Splits into two halves that trace a heart shape |
| 🔱 **Split** | One run splits into two (the arrow follows one branch; tap the other branch to build on it too) |
| 🔺 **Fan** | A triangle that spreads out wider and wider (each domino knocks two) |
| 🧱 **Wall** | Widens to 5 across, then 10 rows fall like a wave |
| 🏰 **Tower** | A 5-storey tower made of dominoes (walls plus roof slabs) that collapses when hit, then sets off the next domino |
| 🛕 **Pyramid** | A 4-level stacked pyramid that collapses the same way |
| 🎉 **Confetti** | A party popper that bursts confetti when hit (a fun ending) |
| 🚀 **Rocket** | Launches with smoke and explodes into fireworks |
| 🔔 **Bell** | Swings and rings *ding-ding* |

### Colors (🎨)
The color you pick applies to **every domino you add from now on**, until you change it again.
- **12 solid colors.**
- **Patterns:** Rainbow (the default), Candy, Ocean, Fire, Bee, Jungle, Surprise (random).
- **🧪 Mix your own:** tap up to 6 colors in order and the pattern repeats.

The color button in the toolbar always shows the current pattern.

---

## 3. Playing

1. Press **▶️ Play**. Bouncing yellow arrows point at the **first domino of every run**.
2. Pick a **starter**:
   - 👉 **Finger**: a cartoon finger pokes the domino
   - 🥢 **Stick**: a long stick reaches in
   - 🎳 **Ball**: a ball rolls in and bumps the domino
   - 🚗 **Car**: a toy car drives in (*vroom*)
3. **Tap a domino.** The run falls from there. You can tap several runs to start them all.
   **🎯 Start** (the yellow button on the right) flies to the first domino of a run. With several runs, each tap goes to the next one ("Start 2 of 3"). Switching to Play does this automatically if no first domino is on screen.
4. **Speed:** 🐢 slow-motion, 🚶 normal, 🐇 fast.
5. **🎬 Director camera** (on by default): the camera finds the falling wave and films it from a good three-quarter angle, zooming out when the wave spreads (splits, walls). If a kid drags the camera around during the show, the director steps aside and a bouncing **🎬 Back to the show** button appears. One tap and the camera flies back to the action. The 🎥 button does the same.
6. When everything stops, you get a **🎉 "Amazing! 241 dominoes fell down!"** card with confetti and a cheer, plus buttons: **Watch again**, **📸 Photo** and **Build more**.

### Stand up and Replay
- **🧱 Stand up** plays a rewind: every domino flies back up in reverse order, last fallen first, in about 1.5 seconds. Towers rebuild themselves piece by piece.
- **🔁 Replay** does the same rewind, then repeats **exactly** what the kid did last time: the same starter, on the same domino(s), with the same timing.
- Going back to **Build** also stands everything back up automatically.

---

## 4. Kid-friendliness checklist
- Big buttons (72–76 px) with emoji icons and one-word labels, so 6-year-olds can use the game without reading.
- A hint bubble says what the current tool does each time you pick it (for example "Draw a path with your finger ✏️").
- Taps are forgiving: tapping *near* a domino counts as tapping it.
- Nothing can be broken by accident. **🆕 New build** (in ☰ and on the 🎉 finish screen) asks first, can save the build to 💾 My builds before clearing, and ↩️ Undo brings it back. Clearing also removes the autosave, so the build stops showing under ▶️ Keep playing on the home page.
- **Autosave**: the build is saved on the iPad and is still there next time.
- **📸 Photos**: the camera button (top bar, the menu, or the finish card) takes a picture of the view. **Save picture** opens the iPad share sheet, where **Save Image** puts it in Photos. Pressing and holding the picture also works.
- **💾 My builds**: save as many builds as you like. Each one gets a picture thumbnail. Tap one to load it; deleting takes two taps. Saving and loading can be undone.
- **🎁 Show me an example** builds a sample course using every trick, so kids can see what's possible.
- Sound effects (clacks, pops, whooshes, cheers) are synthesized in code, with a mute button.
- There is no reading-heavy UI, no score pressure, and no way to lose.

---

## 5. Limits and performance
- Up to **10,000 dominoes**. A friendly message appears when you reach the limit. All dominoes are drawn as one GPU "instanced" mesh (a single draw call), so big builds stay smooth on iPad.
- Each domino is a lightweight rounded box (108 triangles), so 10,000 dominoes is about 1 million triangles. An iPad from around 2021–2022 (A12–A14 chip) handles that easily.
- Only the dominoes that are falling right now are simulated (usually 5–20 at a time), so a huge run costs about the same per frame as a small one. Dominoes that have finished leaning are "settled" and drop out of the simulation.
- **Auto quality**: if the frame rate drops below about 42 fps, the game quietly lowers resolution and shadow quality, one step at a time.

## 5b. Grown-ups settings (hidden)
- In the ☰ menu, **⚙️ Grown-ups** opens only after a **1.6-second press-and-hold** (a progress bar fills), so it won't be opened by accident.
- **Real physics**: dominoes only knock each other over if they actually touch, so gaps and wobbly spacing really fail, like real dominoes. The ☝️ tool places a domino exactly where you tap (no auto-alignment). A small **🔬 Real physics** badge shows in the top bar while it's on, and tapping the badge explains how to turn it off. Off by default; the choice is remembered.

## 5c. Website and offline
- The game is a static site (no server code), so it can be hosted anywhere, for example GitHub Pages.
- It ships with a web-app manifest, an icon and a service worker. On iPad: Safari → Share → **Add to Home Screen** gives a full-screen app icon that also works offline.

---

## 6. Ideas for later (not in the prototype yet)
Roughly in order of how much kids would love them:

*Done since v1: bridges, bell and rocket finales, saved builds with thumbnails, photos, real-physics mode, Home Screen app.*

1. **Video mode**: record the knock-down and save it to Photos.
2. **Share a build** as a link or QR code with a friend or parent.
3. **Challenges**: "Make it reach the flag", "Use exactly 100 dominoes", "Knock over 3 towers". Optional and never required.
4. **More props**: a toy figure that gets bowled over, a balloon that pops, a domino catapult.
5. **More starters**: a dropped marble, a blowing fan, a cat paw.
6. **Paint bucket**: tap an existing domino or run to recolor it.
7. **Domino sizes**: giant and tiny dominoes (a tiny run that knocks a giant one is a classic).
8. **Native app wrapper** (for example Capacitor) for haptic clicks and an App Store listing.

---

## 7. Technical notes
- Plain HTML and JavaScript, no build step: `index.html` plus `game.js`. The 3D library (three.js r187) is bundled into `vendor/three.bundle.min.js` so the game works offline and doesn't depend on a CDN.
- The data model is a list of *pieces* (`domino`, `block`, `tower`, `pyramid`, `popper`, `rocket`, `bell`). Each piece has a position, a direction, a color and a `next` list of the pieces it knocks over. A run is a graph, which is why splits and fans work.
- The fall uses a 2D tipping-and-contact solver in each domino's falling plane. Towers and pyramids break into simple tumbling pieces that land and settle flat.
- Rewind is a recorded animation, not a re-simulation. Every piece remembers when it fell, and the rewind plays those times backwards.
- An occupancy grid (2-unit cells, each holding circles with height ranges) powers collision avoidance, real-physics contact finding, and lets lines pass under bridges.
- The current build autosaves to `localStorage` under the key `dominoRally.v1`. Saved builds (with JPEG thumbnails) live in IndexedDB (`dominoRally` / `builds`). Settings are under `dominoRally.settings`.
- `sw.js` is a network-first service worker: online you always get the newest version, and offline it falls back to the cache.
