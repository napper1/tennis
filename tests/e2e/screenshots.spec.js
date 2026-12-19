import { test } from '@playwright/test';
import { startMatch, freeze } from './helpers.js';

const SIZES = [
  { name: 'landscape', width: 844, height: 390 },
  { name: 'portrait', width: 390, height: 844 },
];

for (const size of SIZES) {
  test(`screenshots ${size.name}`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height });
    await page.goto('/');
    await page.waitForFunction(() => window.__game);
    await page.waitForTimeout(300);
    await page.screenshot({ path: `docs/screenshots/${size.name}-title.png` });
    if (size.name === 'portrait') {
      await page.evaluate(() => window.__game.start());
      await page.waitForTimeout(200);
      await page.screenshot({ path: `docs/screenshots/${size.name}-in-match.png` });
      return;
    }

    await startMatch(page);
    await page.evaluate(() => {
      window.__game.setSeed(11);
      window.__game.setAutoplay(true);
      window.__game.setTimeScale(1);
    });
    await page.waitForFunction(() => {
      const s = window.__game.getState();
      return s.phase === 'rally' && s.rally.shots >= 2 && s.ball.z > 6 && s.ball.vz > 0;
    }, null, { timeout: 30_000 });
    await freeze(page);
    await page.waitForTimeout(150);
    await page.screenshot({ path: `docs/screenshots/${size.name}-rally.png` });

    await page.evaluate(() => window.__game.setTimeScale(1));
    await page.getByRole('button', { name: 'Pause' }).tap();
    await page.waitForTimeout(200);
    await page.screenshot({ path: `docs/screenshots/${size.name}-pause.png` });
    await page.getByRole('button', { name: 'Resume' }).tap();

    await page.evaluate(() => {
      window.__game.setAutoplay(false);
      for (let i = 0; i < 12; i++) window.__game.forcePoint(0);
    });
    await page.waitForSelector('#over-screen:not(.hidden)');
    await page.waitForTimeout(200);
    await page.screenshot({ path: `docs/screenshots/${size.name}-over.png` });
  });
}
