import express from 'express';
import { createServer, context, redis, reddit } from '@devvit/web/server';
import {
  buildShareText,
  evaluateBoard,
  generateDailyPuzzle,
  getTodayUtcKey,
} from '../shared/puzzle.js';

const app = express();
app.use(express.json());

function statsKey(dateKey: string): string {
  return `sc:stats:${dateKey}`;
}

function userSolveKey(username: string, dateKey: string): string {
  return `sc:solve:${username}:${dateKey}`;
}

function userStreakKey(username: string): string {
  return `sc:streak:${username}`;
}

app.get('/api/daily', async (req, res) => {
  try {
    const requestedDate = typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
      ? req.query.date
      : getTodayUtcKey();
    const puzzle = generateDailyPuzzle(requestedDate);
    const username = (await reddit.getCurrentUsername()) ?? 'guest';

    const rawStats = await redis.hGetAll(statsKey(requestedDate));
    const totalSolves = Number(rawStats.totalSolves ?? 0);
    const totalMoves = Number(rawStats.totalMoves ?? 0);
    const parSolves = Number(rawStats.parSolves ?? 0);

    const userRecord = await redis.get(userSolveKey(username, requestedDate));
    const streakRaw = await redis.hGetAll(userStreakKey(username));

    res.json({
      puzzle: {
        dateKey: puzzle.dateKey,
        puzzleNumber: puzzle.puzzleNumber,
        size: puzzle.size,
        difficulty: puzzle.difficulty,
        par: puzzle.par,
        sourceIdx: puzzle.sourceIdx,
        targetIndices: puzzle.targetIndices,
        tiles: puzzle.tiles.map((t) => ({
          row: t.row,
          col: t.col,
          kind: t.kind,
          baseMask: t.baseMask,
          rotation: t.rotation,
          isSource: t.isSource,
          isTarget: t.isTarget,
          locked: t.locked,
        })),
      },
      username,
      completed: userRecord ? JSON.parse(userRecord) : null,
      streak: Number(streakRaw.current ?? 0),
      bestStreak: Number(streakRaw.best ?? 0),
      community: {
        totalSolves,
        avgMoves: totalSolves > 0 ? Number((totalMoves / totalSolves).toFixed(1)) : puzzle.par,
        parRate: totalSolves > 0 ? Math.round((parSolves / totalSolves) * 100) : 0,
      },
    });
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

app.post('/api/complete', async (req, res) => {
  try {
    const { dateKey, rotations, moves } = req.body as {
      dateKey: string;
      rotations: number[];
      moves: number;
    };
    if (!dateKey || !Array.isArray(rotations) || typeof moves !== 'number' || moves < 1) {
      res.status(400).json({ error: 'Invalid completion payload' });
      return;
    }

    const puzzle = generateDailyPuzzle(dateKey);
    if (rotations.length !== puzzle.tiles.length) {
      res.status(400).json({ error: 'Board size mismatch' });
      return;
    }

    // Server-side deterministic verification (prevents tampered completions)
    const evalResult = evaluateBoard(puzzle, rotations);
    if (!evalResult.solved) {
      res.status(400).json({ error: 'Board is not yet solved' });
      return;
    }

    const username = (await reddit.getCurrentUsername()) ?? 'guest';
    const existing = await redis.get(userSolveKey(username, dateKey));
    const streakData = await redis.hGetAll(userStreakKey(username));
    let currentStreak = Number(streakData.current ?? 0);
    let bestStreak = Number(streakData.best ?? 0);

    if (!existing) {
      const todayKey = getTodayUtcKey();
      const prevDate = new Date(Date.now() - 86400000);
      const yesterdayKey = getTodayUtcKey(prevDate);
      if (dateKey === todayKey) {
        currentStreak = streakData.lastDate === yesterdayKey ? currentStreak + 1 : 1;
        bestStreak = Math.max(bestStreak, currentStreak);
        await redis.hSet(userStreakKey(username), {
          current: String(currentStreak),
          best: String(bestStreak),
          lastDate: todayKey,
        });
      }

      await redis.set(
        userSolveKey(username, dateKey),
        JSON.stringify({ moves, par: puzzle.par, solvedAt: new Date().toISOString() })
      );
      await redis.hIncrBy(statsKey(dateKey), 'totalSolves', 1);
      await redis.hIncrBy(statsKey(dateKey), 'totalMoves', Math.round(moves));
      if (moves <= puzzle.par) {
        await redis.hIncrBy(statsKey(dateKey), 'parSolves', 1);
      }
    }

    const shareText = buildShareText(puzzle, rotations, moves, Math.max(1, currentStreak));
    const rawStats = await redis.hGetAll(statsKey(dateKey));
    const totalSolves = Number(rawStats.totalSolves ?? 1);
    const totalMoves = Number(rawStats.totalMoves ?? moves);
    const parSolves = Number(rawStats.parSolves ?? (moves <= puzzle.par ? 1 : 0));

    res.json({
      verified: true,
      streak: Math.max(1, currentStreak),
      bestStreak: Math.max(1, bestStreak),
      shareText,
      community: {
        totalSolves,
        avgMoves: Number((totalMoves / totalSolves).toFixed(1)),
        parRate: Math.round((parSolves / totalSolves) * 100),
      },
    });
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

app.post('/api/share-comment', async (req, res) => {
  try {
    const { shareText } = req.body as { shareText?: string };
    const postId = context.postId;
    if (!postId || !shareText) {
      res.status(400).json({ error: 'Missing postId or shareText' });
      return;
    }
    await reddit.submitComment({ id: postId, text: shareText });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

app.post('/internal/menu/post-create', async (_req, res) => {
  try {
    const subredditName = context.subredditName;
    if (!subredditName) {
      res.status(400).json({ error: 'No subreddit context' });
      return;
    }
    const today = getTodayUtcKey();
    const puzzle = generateDailyPuzzle(today);
    const post = await reddit.submitCustomPost({
      subredditName,
      title: `⚡ Signal Circuit #${puzzle.puzzleNumber} (${today}) — ${puzzle.difficulty} (Par ${puzzle.par})`,
    });
    res.json({ navigateTo: `https://reddit.com/r/${subredditName}/comments/${post.id}` });
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

app.post('/internal/on-app-install', async (_req, res) => {
  res.json({ status: 'ok' });
});

const server = createServer(app);
server.listen(Number(process.env.PORT ?? 3000));
