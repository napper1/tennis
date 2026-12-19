import { describe, it, expect } from 'vitest';
import { newScore, awardPoint, pointLabels, isDeuceCourt } from '../../src/scoring.js';

const play = (score, sequence) => sequence.reduce((s, side) => awardPoint(s, side), score);

describe('scoring', () => {
  it('counts 0, 15, 30, 40 and wins the game on the fourth point', () => {
    let score = newScore();
    expect(pointLabels(score)).toEqual({ near: '0', far: '0', call: null });
    score = play(score, [0, 0, 1]);
    expect(pointLabels(score)).toEqual({ near: '30', far: '15', call: null });
    score = play(score, [0, 0]);
    expect(score.games).toEqual([1, 0]);
    expect(score.points).toEqual([0, 0]);
  });

  it('handles deuce and advantage both ways', () => {
    let score = play(newScore(), [0, 0, 0, 1, 1, 1]);
    expect(pointLabels(score).call).toBe('Deuce');
    score = awardPoint(score, 0);
    expect(pointLabels(score)).toEqual({ near: 'AD', far: '40', call: 'Advantage' });
    score = awardPoint(score, 1);
    expect(pointLabels(score).call).toBe('Deuce');
    score = awardPoint(score, 1);
    expect(pointLabels(score)).toEqual({ near: '40', far: 'AD', call: 'Advantage' });
    expect(score.games).toEqual([0, 0]);
    score = awardPoint(score, 1);
    expect(score.games).toEqual([0, 1]);
  });

  it('alternates the server each game', () => {
    let score = newScore(3, 0);
    score = play(score, [1, 1, 1, 1]);
    expect(score.server).toBe(1);
    score = play(score, [0, 0, 0, 0]);
    expect(score.server).toBe(0);
  });

  it('alternates deuce and ad court each point', () => {
    let score = newScore();
    expect(isDeuceCourt(score)).toBe(true);
    score = awardPoint(score, 0);
    expect(isDeuceCourt(score)).toBe(false);
    score = play(score, [1, 0, 1, 0, 1]);
    expect(pointLabels(score).call).toBe('Deuce');
    expect(isDeuceCourt(score)).toBe(true);
  });

  it('ends the match at three games without needing a two game lead', () => {
    let score = newScore(3);
    score = play(score, Array(8).fill(0).concat(Array(8).fill(1)));
    expect(score.games).toEqual([2, 2]);
    expect(score.winner).toBe(null);
    score = play(score, [1, 1, 1, 1]);
    expect(score.games).toEqual([2, 3]);
    expect(score.winner).toBe(1);
  });

  it('ignores points after the match is won', () => {
    const won = play(newScore(1), [0, 0, 0, 0]);
    expect(won.winner).toBe(0);
    expect(awardPoint(won, 1)).toBe(won);
  });
});
