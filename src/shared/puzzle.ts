/**
 * Signal Circuit — Deterministic Daily Puzzle Engine & Verifier
 * Shared by both Devvit client (React) and server (Express/Redis anti-cheat).
 * Zero external dependencies; runs natively in browser, Vite, and Node.js 22+.
 */

// Bitmask directions: North=1, East=2, South=4, West=8
export const DIR_N = 1;
export const DIR_E = 2;
export const DIR_S = 4;
export const DIR_W = 8;

export const DIRS = [
  { bit: DIR_N, opp: DIR_S, dr: -1, dc: 0 },
  { bit: DIR_E, opp: DIR_W, dr: 0, dc: 1 },
  { bit: DIR_S, opp: DIR_N, dr: 1, dc: 0 },
  { bit: DIR_W, opp: DIR_E, dr: 0, dc: -1 },
];

export type TileKind = 'empty' | 'end' | 'straight' | 'corner' | 'tee' | 'cross';

export interface Tile {
  row: number;
  col: number;
  kind: TileKind;
  baseMask: number;     // Unrotated mask (rotation = 0)
  solvedRot: number;    // 0..3 canonical solution rotation
  rotation: number;     // Current rotation 0..3
  isSource: boolean;
  isTarget: boolean;
  locked: boolean;      // Source/empty/cross tiles don't need rotation
}

export interface DailyPuzzle {
  dateKey: string;      // YYYY-MM-DD (UTC)
  puzzleNumber: number; // Days since 2026-11-11 launch epoch
  size: number;         // 5 (Mon-Thu) or 6 (Fri-Sun)
  difficulty: 'Standard' | 'Weekend Overclock';
  par: number;          // Clockwise quarter-turns to reach the reference solution (alternate routes may beat it)
  sourceIdx: number;
  targetIndices: number[];
  tiles: Tile[];
}

export function rotateMask(mask: number, steps: number): number {
  const k = ((steps % 4) + 4) % 4;
  let m = mask & 0b1111;
  for (let i = 0; i < k; i++) {
    const n = (m & DIR_N) ? DIR_E : 0;
    const e = (m & DIR_E) ? DIR_S : 0;
    const s = (m & DIR_S) ? DIR_W : 0;
    const w = (m & DIR_W) ? DIR_N : 0;
    m = n | e | s | w;
  }
  return m;
}

export function classifyMask(mask: number): { kind: TileKind; baseMask: number; rot: number } {
  const m = mask & 0b1111;
  if (m === 0) return { kind: 'empty', baseMask: 0, rot: 0 };
  if (m === 0b1111) return { kind: 'cross', baseMask: 0b1111, rot: 0 };

  const templates: Array<{ kind: TileKind; base: number }> = [
    { kind: 'end', base: DIR_N },
    { kind: 'straight', base: DIR_N | DIR_S },
    { kind: 'corner', base: DIR_N | DIR_E },
    { kind: 'tee', base: DIR_N | DIR_E | DIR_W },
  ];

  for (const tpl of templates) {
    for (let r = 0; r < 4; r++) {
      if (rotateMask(tpl.base, r) === m) {
        return { kind: tpl.kind, baseMask: tpl.base, rot: r };
      }
    }
  }
  return { kind: 'empty', baseMask: 0, rot: 0 };
}

/** Deterministic PRNG (Mulberry32) seeded from dateKey string */
export function hashSeed(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getTodayUtcKey(now: Date = new Date()): string {
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getPuzzleNumber(dateKey: string): number {
  const epoch = Date.UTC(2026, 10, 11); // 2026-11-11
  const [y, m, d] = dateKey.split('-').map(Number);
  const cur = Date.UTC(y, m - 1, d);
  return Math.max(1, Math.floor((cur - epoch) / 86400000) + 1);
}

/** Generate a 100% guaranteed solvable daily circuit puzzle for dateKey */
export function generateDailyPuzzle(dateKey: string): DailyPuzzle {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0=Sun, 5=Fri, 6=Sat
  const isWeekend = dow === 0 || dow === 5 || dow === 6;
  const size = isWeekend ? 6 : 5;
  const difficulty = isWeekend ? 'Weekend Overclock' : 'Standard';
  const rand = mulberry32(hashSeed(`signal-circuit-v1:${dateKey}`));

  // 1. Build a randomized spanning tree over a connected subset of cells (~75% density)
  const total = size * size;
  const centerR = Math.floor(size / 2);
  const centerC = Math.floor(size / 2);
  const sourceIdx = centerR * size + centerC;

  const masks = new Array<number>(total).fill(0);
  const visited = new Set<number>([sourceIdx]);
  const frontier: number[] = [sourceIdx];
  const targetCellCount = Math.floor(total * 0.78);

  while (visited.size < targetCellCount && frontier.length > 0) {
    // Mix DFS & BFS for varied branch structures
    const pickIdx = rand() < 0.65 ? frontier.length - 1 : Math.floor(rand() * frontier.length);
    const cur = frontier[pickIdx];
    const r = Math.floor(cur / size);
    const c = cur % size;

    const candidates = DIRS.filter((dir) => {
      const nr = r + dir.dr;
      const nc = c + dir.dc;
      if (nr < 0 || nr >= size || nc < 0 || nc >= size) return false;
      return !visited.has(nr * size + nc);
    });

    if (candidates.length === 0) {
      frontier.splice(pickIdx, 1);
      continue;
    }

    const chosen = candidates[Math.floor(rand() * candidates.length)];
    const nxt = (r + chosen.dr) * size + (c + chosen.dc);
    masks[cur] |= chosen.bit;
    masks[nxt] |= chosen.opp;
    visited.add(nxt);
    frontier.push(nxt);
  }

  // 2. Identify leaf nodes (degree 1, excluding source) as Signal Nodes (Targets)
  const leaves: number[] = [];
  for (let i = 0; i < total; i++) {
    if (i === sourceIdx) continue;
    const deg = popcount4(masks[i]);
    if (deg === 1) leaves.push(i);
  }

  // Ensure at least 3 targets (if spanning tree had fewer leaves, pick farthest cells)
  const targetIndices = leaves.slice(0, isWeekend ? 5 : 4);
  if (targetIndices.length < 3) {
    for (const idx of visited) {
      if (idx !== sourceIdx && !targetIndices.includes(idx)) {
        targetIndices.push(idx);
        if (targetIndices.length >= 3) break;
      }
    }
  }
  const targetSet = new Set(targetIndices);

  // 3. Build tiles and deterministically scramble rotatable tiles while counting reference-solution Par turns
  const tiles: Tile[] = [];
  let par = 0;

  for (let i = 0; i < total; i++) {
    const r = Math.floor(i / size);
    const c = i % size;
    const { kind, baseMask, rot } = classifyMask(masks[i]);
    const isSource = i === sourceIdx;
    const isTarget = targetSet.has(i);
    const locked = kind === 'empty' || kind === 'cross' || isSource;

    let startRot = rot;
    if (!locked) {
      const period = kind === 'straight' ? 2 : 4;
      // Scramble ~75% of rotatable tiles
      if (rand() < 0.78) {
        const offset = 1 + Math.floor(rand() * (period - 1));
        startRot = (rot + offset) % 4;
      }
      // Exact clockwise quarter turns needed from startRot to an equivalent solved mask
      const needed = minClockwiseTurns(baseMask, startRot, masks[i]);
      par += needed;
    }

    tiles.push({
      row: r,
      col: c,
      kind,
      baseMask,
      solvedRot: rot,
      rotation: startRot,
      isSource,
      isTarget,
      locked,
    });
  }

  // Guarantee puzzle is never already solved on load
  if (par === 0) {
    for (const t of tiles) {
      if (!t.locked) {
        t.rotation = (t.rotation + 1) % 4;
        par = minClockwiseTurns(t.baseMask, t.rotation, rotateMask(t.baseMask, t.solvedRot));
        break;
      }
    }
  }

  return {
    dateKey,
    puzzleNumber: getPuzzleNumber(dateKey),
    size,
    difficulty,
    par,
    sourceIdx,
    targetIndices,
    tiles,
  };
}

function popcount4(m: number): number {
  return ((m & 1) ? 1 : 0) + ((m & 2) ? 1 : 0) + ((m & 4) ? 1 : 0) + ((m & 8) ? 1 : 0);
}

export function minClockwiseTurns(baseMask: number, currentRot: number, targetMask: number): number {
  for (let step = 0; step < 4; step++) {
    if (rotateMask(baseMask, currentRot + step) === targetMask) return step;
  }
  return 0;
}

/** BFS flood-fill from source to compute powered cells and win state */
export function evaluateBoard(
  puzzle: DailyPuzzle,
  rotations: number[]
): { powered: Set<number>; poweredTargets: number; totalTargets: number; solved: boolean } {
  const { size, sourceIdx, targetIndices, tiles } = puzzle;
  const powered = new Set<number>([sourceIdx]);
  const queue: number[] = [sourceIdx];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    const curMask = rotateMask(tiles[cur].baseMask, rotations[cur]);
    const r = Math.floor(cur / size);
    const c = cur % size;

    for (const dir of DIRS) {
      if ((curMask & dir.bit) === 0) continue;
      const nr = r + dir.dr;
      const nc = c + dir.dc;
      if (nr < 0 || nr >= size || nc < 0 || nc >= size) continue;
      const nxt = nr * size + nc;
      if (powered.has(nxt)) continue;
      const nxtMask = rotateMask(tiles[nxt].baseMask, rotations[nxt]);
      if ((nxtMask & dir.opp) !== 0) {
        powered.add(nxt);
        queue.push(nxt);
      }
    }
  }

  const poweredTargets = targetIndices.filter((idx) => powered.has(idx)).length;
  return {
    powered,
    poweredTargets,
    totalTargets: targetIndices.length,
    solved: poweredTargets === targetIndices.length,
  };
}

/** Generate spoiler-free emoji grid for Reddit comment sharing */
export function buildShareText(
  puzzle: DailyPuzzle,
  rotations: number[],
  moves: number,
  streak: number
): string {
  const { powered } = evaluateBoard(puzzle, rotations);
  const diff = moves - puzzle.par;
  const rating = diff <= 0 ? '⚡ PERFECT PAR' : diff <= 3 ? '🟢 CLEAN ROUTE' : '🔵 CIRCUIT LOCKED';
  const rows: string[] = [];
  for (let r = 0; r < puzzle.size; r++) {
    let line = '';
    for (let c = 0; c < puzzle.size; c++) {
      const idx = r * puzzle.size + c;
      const t = puzzle.tiles[idx];
      if (t.isSource) line += '⚡';
      else if (t.isTarget) line += powered.has(idx) ? '🟢' : '🔴';
      else if (t.kind === 'empty') line += '⬛';
      else line += powered.has(idx) ? '🟦' : '⬜';
    }
    rows.push(line);
  }
  return [
    `Signal Circuit #${puzzle.puzzleNumber} (${puzzle.dateKey}) — ${rating}`,
    `Moves: ${moves} (Par ${puzzle.par}) | Streak: ${streak}🔥`,
    '',
    ...rows,
  ].join('  \n'); // trailing double space = Markdown line break in Reddit comments
}
