// Pure tennis scoring. Sides: 0 = near (human), 1 = far (AI).

const POINT_NAMES = ['0', '15', '30', '40'];

export function newScore(gamesToWin = 3, firstServer = 0) {
  return { points: [0, 0], games: [0, 0], server: firstServer, gamesToWin, winner: null };
}

export function awardPoint(score, side) {
  if (score.winner !== null) return score;
  const points = [...score.points];
  points[side] += 1;
  const other = 1 - side;
  if (points[side] < 4 || points[side] - points[other] < 2) return { ...score, points };

  const games = [...score.games];
  games[side] += 1;
  return {
    ...score,
    points: [0, 0],
    games,
    server: 1 - score.server,
    winner: games[side] >= score.gamesToWin ? side : null,
  };
}

// True when the next point is served from the deuce (right-hand) court.
export function isDeuceCourt(score) {
  return (score.points[0] + score.points[1]) % 2 === 0;
}

export function isGamePoint(score, side) {
  const [mine, theirs] = side === 0 ? score.points : [score.points[1], score.points[0]];
  return mine >= 3 && mine > theirs;
}

// Labels for the HUD, e.g. {near:'30', far:'15', call:null} or {call:'Deuce'}.
export function pointLabels(score) {
  const [a, b] = score.points;
  if (a >= 3 && b >= 3) {
    if (a === b) return { near: '40', far: '40', call: 'Deuce' };
    return a > b
      ? { near: 'AD', far: '40', call: 'Advantage' }
      : { near: '40', far: 'AD', call: 'Advantage' };
  }
  return { near: POINT_NAMES[a], far: POINT_NAMES[b], call: null };
}
