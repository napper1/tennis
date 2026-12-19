import { test, expect } from '@playwright/test';
import { collectConsole, openGame, startMatch, freeze, step, createTouch } from './helpers.js';
import { CONFIG } from '../../src/config.js';
import { tossApexTime } from '../../src/player.js';
import { clamp } from '../../src/utils.js';

const STICK = { id: 1, x: 160, y: 260 };
const SWING = { id: 2, x: 690, y: 220 };
const TOSS_APEX = tossApexTime(CONFIG);

test.describe('Rally Pop', () => {
  let problems;
  test.beforeEach(({ page }) => {
    problems = collectConsole(page);
  });
  test.afterEach(() => {
    expect(problems, problems.join('\n')).toEqual([]);
  });

  test('loads the title screen without console errors', async ({ page }) => {
    await openGame(page);
    await expect(page.getByRole('button', { name: 'Play' })).toBeVisible();
    await expect(page.locator('canvas#scene')).toBeVisible();
    const state = await page.evaluate(() => window.__game.getState());
    expect(state.phase).toBe('idle');
  });

  test('touch: tap to serve, drag to move and multi-touch swing', async ({ page }) => {
    await startMatch(page);
    await freeze(page);
    await page.evaluate(() => window.__game.setSeed(4));
    const touch = await createTouch(page);

    await touch.tap(SWING);
    let state = await step(page, 1);
    expect(state.phase).toBe('toss');

    const stepsToApex = Math.round(TOSS_APEX * 120) - 1;
    await step(page, stepsToApex);
    await touch.tap(SWING);
    state = await step(page, 1);
    expect(state.players[0].hitCount).toBe(1);
    expect(state.phase).toBe('rally');

    const startX = state.players[0].x;
    await touch.start(STICK);
    await touch.move({ ...STICK, x: STICK.x + 60 });
    // The serve plants the feet for a moment, so give the run time to get going.
    state = await step(page, 40);
    expect(state.players[0].x).toBeGreaterThan(startX + 1);

    // Second finger swings while the first keeps steering.
    const swingsBefore = state.players[0].swingCount;
    await touch.tap(SWING);
    state = await step(page, 40);
    expect(state.players[0].swingCount).toBe(swingsBefore + 1);
    expect(state.players[0].x).toBeGreaterThan(startX + 2);
    await touch.end(STICK.id);
  });

  test('a full point played through the debug hook updates the score', async ({ page }) => {
    await startMatch(page);
    await freeze(page);
    await page.evaluate(() => {
      window.__game.setSeed(21);
      window.__game.setAutoplay(true);
    });
    let state;
    for (let i = 0; i < 60; i++) {
      state = await step(page, 60);
      if (state.stats.points > 0) break;
    }
    expect(state.stats.points).toBe(1);
    const { points, games } = state.score;
    expect(points[0] + points[1] + games[0] + games[1]).toBe(1);
    await expect(page.locator('#scoreboard')).toContainText('15');
  });

  test('a match finished with forcePoint shows the match-over screen', async ({ page }) => {
    await startMatch(page);
    await page.evaluate(() => {
      for (let i = 0; i < 12; i++) window.__game.forcePoint(1);
    });
    await expect(page.locator('#over-screen')).toBeVisible();
    await expect(page.locator('#over-title')).toHaveText('Bolt wins');
    await page.getByRole('button', { name: 'Play again' }).tap();
    await expect(page.locator('#over-screen')).toBeHidden();
    expect(await page.evaluate(() => window.__game.getState().score.games)).toEqual([0, 0]);
  });

  test('pause, resume and quit', async ({ page }) => {
    await startMatch(page);
    await page.getByRole('button', { name: 'Pause' }).tap();
    await expect(page.locator('#pause-screen')).toBeVisible();
    expect(await page.evaluate(() => window.__game.getState().paused)).toBe(true);
    await page.getByRole('button', { name: 'Resume' }).tap();
    expect(await page.evaluate(() => window.__game.getState().paused)).toBe(false);
    await page.getByRole('button', { name: 'Pause' }).tap();
    await page.getByRole('button', { name: 'Quit' }).tap();
    await expect(page.getByRole('button', { name: 'Play' })).toBeVisible();
  });

  test('portrait shows the rotate prompt and pauses the game', async ({ page }) => {
    await startMatch(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator('#rotate-screen')).toBeVisible();
    expect(await page.evaluate(() => window.__game.getState().paused)).toBe(true);
    await page.setViewportSize({ width: 844, height: 390 });
    await expect(page.locator('#rotate-screen')).toBeHidden();
    await expect(page.locator('#pause-screen')).toBeVisible();
  });

  test('a full match can be played with touch controls only', async ({ page }) => {
    test.skip(!!process.env.CI, 'Takes several minutes; run it locally with npm run test:e2e.');
    test.setTimeout(330_000);
    await startMatch(page);
    await freeze(page);
    await page.evaluate(() => window.__game.setSeed(8));
    const touch = await createTouch(page);
    await touch.start(STICK);

    const started = Date.now();
    let state = await step(page, 1);
    let lastTossTap = -1;
    let lastStick = '';
    for (let i = 0; i < 20000 && state.phase !== 'matchOver'; i++) {
      const me = state.players[0];
      const ball = state.ball;
      let goalX = 0;
      let tap = false;
      let stepsNext = 12;

      if (state.score.server === 0 && state.phase === 'serve') tap = true;
      if (state.score.server === 0 && state.phase === 'toss') stepsNext = 2;
      if (state.score.server === 0 && state.phase === 'toss' && state.tossTime >= TOSS_APEX - 0.02 && lastTossTap !== state.time) {
        tap = true;
        lastTossTap = state.time;
      }
      if (state.phase === 'rally' && state.rally.lastHitter === 1) {
        goalX = ball.x - 0.7;
        const canHit = !state.rally.isServe || state.rally.bounces > 0;
        const timeToReach = ball.vz > 0 ? (me.z - ball.z) / ball.vz : Infinity;
        if (canHit && timeToReach < 0.03 && timeToReach > -0.05) tap = true;
        stepsNext = timeToReach < 0.4 ? 3 : 8;
      }
      if (state.phase === 'pointOver' || state.phase === 'faultPause') stepsNext = 40;
      const dx = Math.round(clamp((goalX - me.x) / 0.8, -1, 1) * 4) / 4;
      const dz = Math.round(clamp((12.6 - me.z) / 0.8, -1, 1) * 4) / 4;
      if (`${dx},${dz}` !== lastStick) {
        lastStick = `${dx},${dz}`;
        await touch.move({ ...STICK, x: STICK.x + dx * 50, y: STICK.y + dz * 50 });
      }
      if (tap) await touch.tap(SWING);
      state = await step(page, stepsNext);
    }
    await touch.end(STICK.id);

    expect(state.phase).toBe('matchOver');
    expect(state.players[0].hitCount).toBeGreaterThan(5);
    await expect(page.locator('#over-screen')).toBeVisible();
    console.log(`touch match: games ${state.score.games.join('-')}, human hits ${state.players[0].hitCount}, points ${state.stats.points}`);
  });
});
