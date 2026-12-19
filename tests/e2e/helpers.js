// Shared helpers for e2e specs.
export function collectConsole(page) {
  const problems = [];
  page.on('console', (msg) => {
    if (msg.type() !== 'error' && msg.type() !== 'warning') return;
    // Software WebGL (SwiftShader) logs driver performance notes that aren't problems with the game.
    if (msg.text().includes('GL Driver Message')) return;
    problems.push(`${msg.type()}: ${msg.text()}`);
  });
  page.on('pageerror', (err) => problems.push(`pageerror: ${err.message}`));
  return problems;
}

export async function openGame(page) {
  await page.goto('/');
  await page.waitForFunction(() => window.__game);
}

export async function startMatch(page) {
  await openGame(page);
  await page.getByRole('button', { name: 'Play' }).tap();
  await page.waitForFunction(() => window.__game.getState().phase === 'serve');
}

// Stop real-time play so the test drives the fixed step itself.
export async function freeze(page) {
  await page.evaluate(() => window.__game.setTimeScale(0));
}

export async function step(page, n) {
  return page.evaluate((count) => window.__game.step(count), n);
}

// Raw multi-touch through CDP. touchStart/touchMove take every finger that is down; touchEnd takes the fingers lifted.
export async function createTouch(page) {
  const client = await page.context().newCDPSession(page);
  let down = [];
  const send = (type, points) => client.send('Input.dispatchTouchEvent', {
    type,
    touchPoints: points.map((p) => ({ x: p.x, y: p.y, id: p.id, radiusX: 2, radiusY: 2, force: 1 })),
  });
  return {
    async start(point) {
      down = [...down.filter((p) => p.id !== point.id), point];
      await send('touchStart', down);
    },
    async move(point) {
      down = down.map((p) => (p.id === point.id ? point : p));
      await send('touchMove', down);
    },
    async end(id) {
      const lifted = down.filter((p) => p.id === id);
      down = down.filter((p) => p.id !== id);
      await send('touchEnd', lifted);
    },
    async tap(point) {
      await this.start(point);
      await this.end(point.id);
    },
  };
}
