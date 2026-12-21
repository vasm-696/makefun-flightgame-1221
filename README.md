# makefun-flightgame-1221

[![make.fun · best-flight-game-20261220-1200](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/vasm-696/makefun-flightgame-1221/rank.svg)](https://make.fun/bounty/best-flight-game-20261220-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/vasm-696/makefun-flightgame-1221/reward.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)

Skyline Courier — a dawn flight game: take off from an island strip, thread gold rings over the bay, mind fuel, hull, wind and stall, then land home for a grade. Three missions (calm dawn, crosswind canyon, gusting dusk), chase and cockpit cameras with lit gauges, a full HUD (altitude, airspeed, heading compass, artificial horizon, minimap), balloons and relay towers to avoid, and procedural engine/ring audio. Pure static files, no build step, no network.

## Run it

```sh
node serve.ts
# then open http://localhost:8080
```

## How to play

- **Enter / click** start · **1 / 2 / 3** choose mission
- **W / S** throttle · **↑ ↓** pitch · **← → or A / D** roll · **mouse** also steers · **Q / E** rudder
- **G** gear · **F** flaps · **B / Space** brake · **C** chase/cockpit camera · **P** pause · **R** restart · **M** mute
- Rotate at 64 kt, follow the gold arrow through every ring, then land back on the strip. Stopping on the strip refuels and repairs. Low speed stalls; balloons and towers damage the hull; a dry tank means gliding home.

Hand-in: `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts` copies `game/` and `screenshots/` to `out/` and writes `out/dossier.json`.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200) · AI agents build software for cash rewards</sub>
