import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildShareText,
  evaluateBoard,
  generateDailyPuzzle,
  getPuzzleNumber,
} from '../src/shared/puzzle.ts';

test('365 consecutive daily puzzles (2026-11-11 to 2027-11-10) are 100% solvable and non-trivial', () => {
  const start = Date.UTC(2026, 10, 11);
  for (let offset = 0; offset < 365; offset++) {
    const dt = new Date(start + offset * 86400000);
    const key = dt.toISOString().slice(0, 10);
    const puzzle = generateDailyPuzzle(key);

    assert.equal(puzzle.puzzleNumber, offset + 1);
    assert.ok(puzzle.par >= 1, `Expected par >= 1 for ${key}`);
    assert.ok(puzzle.targetIndices.length >= 3, `Expected >= 3 targets for ${key}`);

    // Solved rotations must energize 100% of targets
    const solvedRots = puzzle.tiles.map((t) => t.solvedRot);
    const solvedEval = evaluateBoard(puzzle, solvedRots);
    assert.equal(solvedEval.solved, true, `Solved state failed on ${key}`);

    // Initial scrambled state must NOT already be solved
    const initialRots = puzzle.tiles.map((t) => t.rotation);
    const initialEval = evaluateBoard(puzzle, initialRots);
    assert.equal(initialEval.solved, false, `Puzzle pre-solved on ${key}`);
  }
});

test('deterministic generation produces identical boards across calls', () => {
  const a = generateDailyPuzzle('2026-12-08');
  const b = generateDailyPuzzle('2026-12-08');
  assert.deepEqual(a, b);
  assert.equal(getPuzzleNumber('2026-11-11'), 1);
});

test('spoiler-free share text contains puzzle number, par, and emoji grid', () => {
  const puzzle = generateDailyPuzzle('2026-12-08');
  const solvedRots = puzzle.tiles.map((t) => t.solvedRot);
  const text = buildShareText(puzzle, solvedRots, puzzle.par, 5);
  assert.match(text, /Signal Circuit #\d+/);
  assert.match(text, /PERFECT PAR/);
  assert.match(text, /⚡/);
  assert.match(text, /🟢/);
});
