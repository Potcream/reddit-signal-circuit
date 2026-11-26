import React, { useEffect, useMemo, useState } from 'react';
import {
  DIR_E,
  DIR_N,
  DIR_S,
  DIR_W,
  DailyPuzzle,
  buildShareText,
  evaluateBoard,
  generateDailyPuzzle,
  getTodayUtcKey,
  rotateMask,
} from '../shared/puzzle';

interface CommunityStats {
  totalSolves: number;
  avgMoves: number;
  parRate: number;
}

function shiftDate(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return getTodayUtcKey(dt);
}

function TileSvg({
  mask,
  powered,
  isSource,
  isTarget,
  locked,
}: {
  mask: number;
  powered: boolean;
  isSource: boolean;
  isTarget: boolean;
  locked: boolean;
}) {
  const stroke = powered ? '#38bdf8' : '#475569';
  const glow = powered ? 'drop-shadow(0 0 6px rgba(56,189,248,0.85))' : 'none';
  return (
    <svg viewBox="0 0 100 100" className="tile-svg" style={{ filter: glow }}>
      {(mask & DIR_N) !== 0 && <line x1="50" y1="50" x2="50" y2="0" stroke={stroke} strokeWidth="14" strokeLinecap="round" />}
      {(mask & DIR_E) !== 0 && <line x1="50" y1="50" x2="100" y2="50" stroke={stroke} strokeWidth="14" strokeLinecap="round" />}
      {(mask & DIR_S) !== 0 && <line x1="50" y1="50" x2="50" y2="100" stroke={stroke} strokeWidth="14" strokeLinecap="round" />}
      {(mask & DIR_W) !== 0 && <line x1="50" y1="50" x2="0" y2="50" stroke={stroke} strokeWidth="14" strokeLinecap="round" />}
      {mask !== 0 && <circle cx="50" cy="50" r="9" fill={stroke} />}
      {isSource && (
        <>
          <circle cx="50" cy="50" r="24" fill="#0f172a" stroke="#f59e0b" strokeWidth="6" />
          <text x="50" y="59" textAnchor="middle" fontSize="26" fill="#fbbf24">⚡</text>
        </>
      )}
      {isTarget && (
        <>
          <circle
            cx="50"
            cy="50"
            r="22"
            fill={powered ? '#064e3b' : '#1e293b'}
            stroke={powered ? '#34d399' : '#94a3b8'}
            strokeWidth="6"
          />
          <circle cx="50" cy="50" r="9" fill={powered ? '#34d399' : '#64748b'} />
        </>
      )}
      {locked && !isSource && mask !== 0 && (
        <circle cx="84" cy="16" r="6" fill="#64748b" />
      )}
    </svg>
  );
}

export default function App() {
  const today = useMemo(() => getTodayUtcKey(), []);
  const [dateKey, setDateKey] = useState(today);
  const [puzzle, setPuzzle] = useState<DailyPuzzle>(() => generateDailyPuzzle(today));
  const [rotations, setRotations] = useState<number[]>(() => puzzle.tiles.map((t) => t.rotation));
  const [moves, setMoves] = useState(0);
  const [streak, setStreak] = useState(0);
  const [community, setCommunity] = useState<CommunityStats>({ totalSolves: 0, avgMoves: puzzle.par, parRate: 0 });
  const [shareText, setShareText] = useState('');
  const [statusMsg, setStatusMsg] = useState('Tap any conduit tile to rotate 90° and power every green node.');
  const [postedComment, setPostedComment] = useState(false);

  useEffect(() => {
    let active = true;
    const localPuzzle = generateDailyPuzzle(dateKey);
    setPuzzle(localPuzzle);
    setRotations(localPuzzle.tiles.map((t) => t.rotation));
    setMoves(0);
    setShareText('');
    setPostedComment(false);
    setStatusMsg('Tap any conduit tile to rotate 90° and power every node.');

    fetch(`/api/daily?date=${encodeURIComponent(dateKey)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setStreak(data.streak ?? 0);
        if (data.community) setCommunity(data.community);
      })
      .catch(() => {
        /* Standalone offline fallback works automatically */
      });

    return () => {
      active = false;
    };
  }, [dateKey]);

  const boardState = useMemo(() => evaluateBoard(puzzle, rotations), [puzzle, rotations]);

  useEffect(() => {
    if (!boardState.solved || moves === 0) return;
    const localShare = buildShareText(puzzle, rotations, moves, Math.max(1, streak));
    setShareText(localShare);
    setStatusMsg(moves <= puzzle.par ? 'Perfect Par! Circuit fully energized.' : 'Circuit complete! Share your grid below.');

    fetch('/api/complete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dateKey: puzzle.dateKey, rotations, moves }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data) return;
        if (data.streak) setStreak(data.streak);
        if (data.community) setCommunity(data.community);
        if (data.shareText) setShareText(data.shareText);
      })
      .catch(() => {});
  }, [boardState.solved]);

  const handleRotate = (idx: number, delta = 1) => {
    if (boardState.solved || puzzle.tiles[idx].locked) return;
    setRotations((prev) => {
      const next = [...prev];
      next[idx] = (next[idx] + delta + 4) % 4;
      return next;
    });
    setMoves((m) => m + 1);
  };

  const handleReset = () => {
    setRotations(puzzle.tiles.map((t) => t.rotation));
    setMoves(0);
    setShareText('');
    setPostedComment(false);
    setStatusMsg('Board reset. Route power from ⚡ to every node.');
  };

  const handleShareComment = async () => {
    if (!shareText || postedComment) return;
    try {
      const res = await fetch('/api/share-comment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ shareText }),
      });
      if (res.ok) {
        setPostedComment(true);
        setStatusMsg('Posted your spoiler-free grid to the Reddit comments!');
      } else {
        await navigator.clipboard?.writeText(shareText);
        setStatusMsg('Copied spoiler-free grid to clipboard.');
      }
    } catch {
      await navigator.clipboard?.writeText(shareText);
      setStatusMsg('Copied spoiler-free grid to clipboard.');
    }
  };

  return (
    <div className="sc-app">
      <header className="sc-header">
        <div>
          <h1>⚡ Signal Circuit <span className="pill">#{puzzle.puzzleNumber}</span></h1>
          <p className="subtitle">{puzzle.dateKey} · {puzzle.difficulty} ({puzzle.size}×{puzzle.size})</p>
        </div>
        <div className="stats-bar">
          <div className="stat"><span>Nodes</span><strong>{boardState.poweredTargets}/{boardState.totalTargets}</strong></div>
          <div className="stat"><span>Moves</span><strong>{moves}</strong></div>
          <div className="stat"><span>Par</span><strong>{puzzle.par}</strong></div>
          <div className="stat"><span>Streak</span><strong>{streak}🔥</strong></div>
        </div>
      </header>

      <div className="banner">{statusMsg}</div>

      <main className="board-wrap">
        <div
          className="board"
          style={{ gridTemplateColumns: `repeat(${puzzle.size}, minmax(0, 1fr))` }}
          role="grid"
          aria-label="Signal Circuit board"
        >
          {puzzle.tiles.map((tile, idx) => {
            const curMask = rotateMask(tile.baseMask, rotations[idx]);
            const isPowered = boardState.powered.has(idx);
            return (
              <button
                key={idx}
                type="button"
                className={`cell ${tile.locked ? 'locked' : 'rotatable'} ${isPowered ? 'powered' : ''} ${tile.kind === 'empty' ? 'empty' : ''}`}
                onClick={() => handleRotate(idx, 1)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  handleRotate(idx, -1);
                }}
                disabled={tile.locked || boardState.solved}
                aria-label={`Row ${tile.row + 1} Col ${tile.col + 1} ${tile.kind}`}
              >
                {tile.kind !== 'empty' && (
                  <TileSvg
                    mask={curMask}
                    powered={isPowered}
                    isSource={tile.isSource}
                    isTarget={tile.isTarget}
                    locked={tile.locked}
                  />
                )}
              </button>
            );
          })}
        </div>
      </main>

      <footer className="controls">
        <button className="btn" onClick={handleReset}>Reset</button>
        <button className="btn" onClick={() => setDateKey(shiftDate(dateKey, -1))}>← Prev Day</button>
        <button className="btn" onClick={() => setDateKey(today)} disabled={dateKey === today}>Today</button>
        {boardState.solved && (
          <button className="btn primary" onClick={handleShareComment} disabled={postedComment}>
            {postedComment ? 'Shared to Comments ✓' : 'Post Grid to Comments'}
          </button>
        )}
      </footer>

      {community.totalSolves > 0 && (
        <div className="community-bar">
          Subreddit today: <strong>{community.totalSolves}</strong> solves · Avg <strong>{community.avgMoves}</strong> moves · <strong>{community.parRate}%</strong> hit Par
        </div>
      )}

      {shareText && (
        <pre className="share-box">{shareText}</pre>
      )}
    </div>
  );
}
