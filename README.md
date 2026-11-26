# Signal Circuit — Daily Logic Puzzle for Reddit (Devvit Web)

**Signal Circuit** is a bite-sized daily circuit-routing puzzle built on **Reddit's Developer Platform (Devvit Web)** for **Reddit's Game of the Day Hackathon**.

Every day at `00:00 UTC`, every Redditor receives the exact same deterministic circuit grid (5×5 **Standard** Monday–Thursday, 6×6 **Weekend Overclock** Friday–Sunday). Rotate conduits to route power from the central **⚡ Power Source** to every **🟢 Signal Node**, beat **Par**, keep your daily streak alive, and post a **spoiler-free emoji grid** straight to the Reddit comment thread.

---

## How to Play

1. **Tap / Click** any conduit tile to rotate it **90° clockwise** (right-click rotates counter-clockwise).
2. Watch energy flow in real time from the central **⚡ Source** through connected conduits.
3. Energize **all Signal Nodes** in as few moves as possible — aim for **Par** (the quarter-turns needed to reach the reference solution — clever alternate routes can beat it).
4. Once solved, click **Post Grid to Comments** to share your spoiler-free emoji grid and compare moves with your subreddit's daily average and Par rate.
5. Want more? Use **← Prev Day** to play previous daily puzzles from the archive.

---

## Key Features

- **Intuitive Zero-Friction Onboarding**: Launches straight into today's interactive board with contextual 1-line status prompts — no walls of text or modal clutter.
- **Mathematically Calibrated Daily Content**: Deterministic Mulberry32 PRNG + spanning-tree generator (`src/shared/puzzle.ts`) guarantees 100% solvability, non-trivial scrambles, a reference-solution Par, and a weekday/weekend difficulty curve — verified across 365 consecutive days by automated tests (`npm test`).
- **Server-Verified Anti-Cheat & Community Stats**: Express backend (`src/server/index.ts`) re-validates submitted board rotations before recording streaks, subreddit solve counts, average moves, and Par completion rate in Devvit Redis.
- **Native Reddit Community Loop**: One-click spoiler-free emoji comment sharing (`reddit.submitComment`) and moderator menu action (`Post Today's Signal Circuit`) via `devvit.json`.

---

## Tech Stack

- **Platform**: Reddit Devvit Web (`@devvit/web`, Interactive Posts, Redis, Reddit API)
- **Frontend**: React 19, TypeScript, Vite, crisp inline SVG conduits
- **Backend**: Express 5, TypeScript, esbuild bundle (`dist/server/index.cjs`)
- **Tests**: Node.js built-in test runner (`tests/puzzle.test.mjs`)

---

## Requirements

- Node.js 22+ (tested on Node 24) and npm
- A Reddit account with Devvit access (only for playtest / upload)

## Install, Test & Build

```bash
git clone https://github.com/Potcream/reddit-signal-circuit.git
cd reddit-signal-circuit

# 1. Run deterministic 365-day solver & parity tests (no install needed on Node 22+)
npm test

# 2. Install Devvit Web & frontend dependencies
npm install

# 3. Build client (dist/client) + server (dist/server/index.cjs) bundles
npm run build
```

## Run on Reddit (Devvit)

```bash
npx devvit login                              # opens a browser to authorize your Reddit account
npx devvit upload                             # registers the app (rename "name" in devvit.json if taken)
npx devvit install <your-test-subreddit>      # install into a public test subreddit you moderate
# or live-reload while developing:
npx devvit playtest <your-test-subreddit>
```

Then open the subreddit, use the moderator menu item **Post Today's Signal Circuit**, and play the interactive post.

## Demo

- **Standalone preview (no Reddit needed)**: open `preview/index.html` in any browser to play the puzzle engine offline.
- **Live demo**: see the Devpost submission for the test subreddit and demo post links.

## Project Layout

| Path | Purpose |
|---|---|
| `src/shared/puzzle.ts` | Deterministic daily puzzle generator, solver check, Par, share text |
| `src/client/` | React 19 interactive post UI (inline SVG board) |
| `src/server/index.ts` | Express endpoints: today's puzzle, verified completion, streaks/stats in Redis, comment sharing, mod menu |
| `devvit.json` | Devvit Web app config (post entrypoint, server, menu, triggers, permissions) |
| `tests/puzzle.test.mjs` | Node test runner: 365-day solvability, determinism, share text |

---

## License

MIT License — see `LICENSE`.
