import { test, expect } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { startMatch } from './helpers.js';

test('performance: frame time, draw calls and triangles', async ({ page }) => {
  await startMatch(page);
  await page.evaluate(() => {
    window.__game.setSeed(3);
    window.__game.setAutoplay(true);
    window.__game.getPerf();
  });
  await page.waitForTimeout(6000);
  const result = await page.evaluate(() => ({ ...window.__game.getPerf(), ...window.__game.getRenderStats() }));
  const report = [
    '# Performance check',
    '',
    `Headless Chrome, 844x390 landscape phone profile, autoplay rally for 6 s.`,
    '',
    `- Frames: ${result.frames}`,
    `- Average frame time: ${result.avgFrameMs.toFixed(2)} ms (${(1000 / result.avgFrameMs).toFixed(1)} fps)`,
    `- Draw calls: ${result.drawCalls}`,
    `- Triangles: ${result.triangles}`,
    '',
  ].join('\n');
  console.log(report);
  writeFileSync('docs/perf-report.md', report);
  expect(result.drawCalls).toBeLessThan(100);
  expect(result.triangles).toBeLessThan(100_000);
  if (!process.env.PERF_SKIP_FPS) expect(result.avgFrameMs).toBeLessThan(1000 / 55);
});
