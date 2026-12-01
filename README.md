# Ashen Lantern

[![make.fun · best-survival-game-20261130-2200](https://make.fun/badge/best-survival-game-20261130-2200.svg)](https://make.fun/bounty/best-survival-game-20261130-2200?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)
[![rank](https://make.fun/badge/best-survival-game-20261130-2200/1437843430/ashen-lantern-survival/rank.svg)](https://make.fun/bounty/best-survival-game-20261130-2200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)
[![reward](https://make.fun/badge/best-survival-game-20261130-2200/1437843430/ashen-lantern-survival/reward.svg)](https://make.fun/bounty/best-survival-game-20261130-2200?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)

An original offline survival game for the make.fun competition
`best-survival-game-20261130-2200`. Wren, a lantern-keeper, is shipwrecked on
Ember Isle. Survive 5 days — gather by day, keep the fire lit and the shade wolves
off by night — and light the Beacon so a passing ship can see her.

## How to play

Serve the game and open it in a desktop browser:

```sh
node serve.ts
# open http://localhost:8080
```

No network, no build step, no library: plain static files under `game/`, vanilla
canvas, and WebAudio sounds synthesised in code.

## Controls

| Key | Action |
| --- | --- |
| WASD / Arrows | Move |
| Mouse click | Use the equipped tool toward the cursor |
| 1 / 2 / 3 | Hatchet / Spear / Torch |
| F | Eat a berry (+25 hunger, +4 health) |
| B | Build menu (click a recipe, then click the island) |
| Space | Dodge-roll (brief invulnerability, 6 s cooldown) |
| P | Pause |
| M | Mute |

## Gathering

Walk up to a resource and click toward it. Pine trees take 3 hatchet hits and drop
2 wood, rocks take 3 hits and drop 2 stone, berry bushes give 2 berries in one pick
and regrow the next day, fibre tufts give 1 fibre and regrow the next day. Drops pop
out and are picked up by walking over them.

## Building (B)

| Building | Cost | What it does |
| --- | --- | --- |
| Campfire | 5 wood, 3 stone | Warmth nearby; wolves keep their distance |
| Shelter | 8 wood, 4 fibre | Halves hunger drain and slowly heals inside |
| Spike wall | 4 wood | Blocks wolves; they chew through its 3 HP |
| Beacon | 10 wood, 5 stone | Build it by a campfire; light it on Day 5 — rescue comes at the next dawn |

## Day and night

One day is 120 seconds: 75 s of daylight, 45 s of night. Hunger drains all the
time (faster while moving and rolling); warmth drains at night away from fire and
refills near a campfire or during the day. At 0 hunger Wren starves; at 0 warmth she
freezes. Resting in a shelter halves hunger drain and heals.

Shade wolves come out at night — 2 on the first night, one more each night after,
up to 5. They stalk, circle, wind up and lunge; a bite costs 12 health. They will
not step into campfire light, and a lit torch keeps them at arm's length. Two spear
hits drive one off (it drops a fibre tuft).

## Scoring

Days survived are worth 100 each, a building 45, a wolf driven off 60, a resource
harvested 5. The best days survived are kept in the browser between visits.

## Screenshots

Four staged scenes, each played forward from a fresh world by the autopilot in
`game/src/shots.js` (`?shot=…&seed=1`):

1. `1-start.jpg` — title screen over the island at midday.
2. `2-play.jpg` — midday gathering, campfire built, inventory filling up.
3. `3-night.jpg` — night, campfire lit, shelter and spikes up, wolves closing in.
4. `4-end.jpg` — the run ends: taken by the shade wolves.

## Sounds

All sounds are synthesised WebAudio in `game/src/audio.js` (chop, clink, pickup,
craft, eat, growl, yelp, dawn chime, rescue fanfare, campfire crackle). Nothing is
loaded from a file.
