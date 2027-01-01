# Mira Bhayandar Simulator — shared city server

The open-world Mira Bhayandar game, with the city run on a server so that everyone who plays is in the same city.

- `public/` — the game as the browser loads it (three.js, models, `map.json`).
- `public/src/core.js` — the living city with no drawing in it: traffic, people, signals, local trains and metro. The server runs it for everyone; the browser runs it itself when there is no server (the game then plays alone, as before).
- `public/src/graph.js`, `kinds.js` — the road network and the vehicle kinds, shared by both.
- `public/src/net.js`, `remote.js` — the browser's line to the server, and the other players' rides with their name tags.
- `server/server.js` — serves the files and runs the city over a WebSocket at `/ws` (20 steps a second, a snapshot to each player 10 times a second).

## What is shared and what is not

Shared, run by the server: the clock (day and night), the rain, the signals, every train, and all traffic and people around every player. Players see each other's vehicles, knock the same pedestrians over, and flag down the same passengers.

Still in each browser: your own driving (so the controls answer at once), your money, fuel, day book and police trouble. Players' vehicles do not collide with each other yet.

## Run it

```
npm ci
npm start            # http://localhost:8080 ; PORT=80 to change
```

`/health` gives the player count and the server's step time.

## Put it on a VPS

On an Ubuntu or Debian server, as root:

```
curl -fsSL https://raw.githubusercontent.com/suresh-3x/ai-agents/claude/practical-clarke-cr71gj/mira-sim/deploy/install.sh | bash
```

It installs Node.js 22, clones this branch to `/opt/mira-sim`, and runs it as the `mira-sim` systemd service on port 80. Run it again to update. Logs: `journalctl -u mira-sim -f`.

## How far it goes

Measured on 4 vCPUs: one player costs about 0.35 ms of server time per step; 20 players spread over the city about 15 ms of the 50 ms each step has. Each player receives about 0.6–0.7 Mbit/s (vehicles to 500 m, people to 200 m, the far ones at half rate). Players together share one city's worth of traffic. The server takes 20 players at most (`MAX_PLAYERS`).
