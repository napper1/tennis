// Shared helpers for e2e specs.
export function collectConsole(page) {
  const problems = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error' || msg.type() === 'warning') problems.push(`${msg.type()}: ${msg.text()}`);
  });
  page.on('pageerror', (err) => problems.push(`pageerror: ${err.message}`));
  return problems;
}

export async function startMatch(page) {
  await page.goto('/');
  await page.waitForFunction(() => window.__game);
  await page.getByRole('button', { name: 'Play' }).tap();
  await page.waitForFunction(() => window.__game.getState().phase === 'serve');
}

// Freeze real-time play so the test drives the fixed step itself.
export async function freeze(page) {
  await page.evaluate(() => window.__game.setTimeScale(0));
}
