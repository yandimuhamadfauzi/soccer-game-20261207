// Jakarta Night Cup — headless playtest + screenshots.
// Serves game/ on localhost, drives the real game in Chromium, asserts the
// mechanics (start, move, pass, shoot, full match, zero console errors)
// and takes the 4 staged screenshots. Lives in tests/, not in the entry.
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const ROOT = process.env.GAME_ROOT ?? new URL('..', import.meta.url).pathname;
const PORT = 8902;
const BASE = `http://127.0.0.1:${PORT}`;
const SHOTS = `${ROOT}screenshots`;
mkdirSync(SHOTS, { recursive: true });

const server = spawn('node', ['serve.ts', '--port', String(PORT)], { cwd: ROOT, stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let passed = 0, failed = 0;
const failures = [];
async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`  PASS ${name}`);
  } catch (err) {
    failed += 1;
    failures.push(name);
    console.log(`  FAIL ${name}: ${err.message}`);
  }
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

const browser = await chromium.launch({
  executablePath: `${process.env.HOME}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`,
  args: ['--no-sandbox', '--disable-gpu-sandbox', '--use-gl=swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const consoleErrors = [];
const failedRequests = [];
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
page.on('pageerror', (e) => consoleErrors.push(`pageerror: ${e.message}`));
page.on('requestfailed', (r) => failedRequests.push(`${r.url()} ${r.failure()?.errorText ?? ''}`));
page.on('response', (r) => { if (r.status() >= 400) failedRequests.push(`${r.url()} HTTP ${r.status()}`); });

const snap = () => page.evaluate(() => {
  const s = window.__jakarta.state;
  return {
    mode: s.mode, clock: s.clock, score: { ...s.score },
    ball: { x: s.ball.x, y: s.ball.y, owner: s.ball.owner ? s.ball.owner.name : null, vx: s.ball.vx },
    controlled: s.controlled ? { name: s.controlled.name, x: s.controlled.x, y: s.controlled.y } : null,
    shots: { ...s.shots }, stamina: s.stamina, overtime: s.overtime,
  };
});

try {
  await sleep(900);
  console.log('== Jakarta Night Cup mechanics ==');

  await test('1. start screen: mode=start, 12 players, 0-0, clock 2:00', async () => {
    await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
    await sleep(500);
    const s = await page.evaluate(() => ({
      mode: window.__jakarta.state.mode,
      n: window.__jakarta.state.players.length,
      clock: window.__jakarta.state.clock,
    }));
    assert(s.mode === 'start', `mode=${s.mode}`);
    assert(s.n === 12, `players=${s.n}`);
    assert(s.clock === 120, `clock=${s.clock}`);
  });

  await test('2. click kicks off: mode=play, clock counts down', async () => {
    await page.mouse.click(640, 400);
    await sleep(400);
    const a = await snap();
    assert(a.mode === 'play', `mode=${a.mode}`);
    await sleep(1500);
    const b = await snap();
    assert(b.clock < a.clock, `clock stuck: ${a.clock} -> ${b.clock}`);
  });

  await test('3. ArrowRight moves the controlled player', async () => {
    // Pin the ball to the controlled player so control cannot switch mid-test,
    // and keep Komodo off him so no tackle interrupts the move.
    const who = await page.evaluate(() => {
      const s = window.__jakarta.state;
      s.ball.owner = s.controlled;
      s.ball.lastTouch = 'garuda';
      for (const p of s.players) {
        if (p.team === 'komodo') { p.x = 300; p.y = 400; p.tackleCd = s.time + 3; }
      }
      return { name: s.controlled.name, x: s.controlled.x };
    });
    await page.keyboard.down('ArrowRight');
    await sleep(1100);
    await page.keyboard.up('ArrowRight');
    const after = await page.evaluate((name) => {
      const p = window.__jakarta.state.players.find((q) => q.name === name && q.team === 'garuda');
      return { x: p.x };
    }, who.name);
    assert(after.x > who.x + 25,
      `${who.name} x ${who.x.toFixed(0)} -> ${after.x.toFixed(0)}`);
  });

  await test('4. Space passes: the ball leaves the controlled player', async () => {
    // Make sure the controlled player has the ball first.
    await page.evaluate(() => {
      const s = window.__jakarta.state;
      s.ball.owner = s.controlled;
      s.ball.lastTouch = 'garuda';
    });
    await sleep(200);
    await page.keyboard.press('Space');
    // Poll: the pass may be received by a teammate, or the ball may travel.
    let passedOn = false;
    const origin = await snap();
    for (let i = 0; i < 7; i++) {
      await sleep(100);
      const s = await snap();
      if (s.ball.owner !== origin.controlled.name || Math.abs(s.ball.x - origin.ball.x) > 60) {
        passedOn = true;
        break;
      }
    }
    assert(passedOn, `ball never left ${origin.controlled.name}`);
  });

  await test('5. Shift shoots: shots.garuda increments', async () => {
    const setupShot = () => page.evaluate(() => {
      const s = window.__jakarta.state;
      const me = s.controlled;
      me.x = 1000; me.y = 400; me.facing = 0;
      me.kickCd = 0;
      s.ball.owner = me;
      s.ball.lastTouch = 'garuda';
      s.lastShotAt.garuda = s.time + 10; // AI cooldown: no auto-shot before the manual one (doShoot ignores it)
      // Keep Komodo off the ball for this isolated shot.
      for (const p of s.players) {
        if (p.team === 'komodo') { p.x = 300; p.y = 400; p.tackleCd = s.time + 3; }
      }
    });
    await setupShot();
    // A goal celebration may be running: wait for play, then re-pin the shot.
    await page.waitForFunction(() => window.__jakarta.state.mode === 'play', null, { timeout: 8000 });
    await setupShot();
    await page.waitForFunction(() => {
      const s = window.__jakarta.state;
      return s.mode === 'play' && s.ball.owner === s.controlled;
    }, null, { timeout: 5000 });
    await sleep(200);
    const before = await snap();
    await page.keyboard.press('Shift');
    await sleep(300);
    const after = await snap();
    assert(after.shots.garuda === before.shots.garuda + 1,
      `shots ${before.shots.garuda} -> ${after.shots.garuda}`);
  });

  await test('6. demo auto-plays a full match to full-time with a score', async () => {
    await page.goto(`${BASE}/?demo=1`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.__jakarta.state.mode === 'fulltime', null, { timeout: 90000 });
    const s = await snap();
    assert(s.mode === 'fulltime', `mode=${s.mode}`);
    console.log(`  full-time score: Garuda ${s.score.garuda} - ${s.score.komodo}`);
  });

  await test('7. zero console errors and zero failed requests', async () => {
    assert(consoleErrors.length === 0, `console errors: ${consoleErrors.slice(0, 3).join(' | ')}`);
    assert(failedRequests.length === 0, `failed requests: ${failedRequests.slice(0, 3).join(' | ')}`);
  });
} finally {
  console.log('== screenshots ==');
  const shots = [
    ['1-kickoff.jpg', '?shot=kickoff&seed=1'],
    ['2-attack.jpg', '?shot=attack&seed=1'],
    ['3-goal.jpg', '?shot=goal&seed=1'],
    ['4-fulltime.jpg', '?shot=fulltime&seed=1'],
  ];
  for (const [name, query] of shots) {
    await page.goto(`${BASE}/${query}`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.__shotReady === true, null, { timeout: 10000 });
    await sleep(350);
    await page.screenshot({ path: `${SHOTS}/${name}`, type: 'jpeg', quality: 82 });
    console.log(`  shot ${name}`);
  }
  console.log(`console errors: ${consoleErrors.length}; failed requests: ${failedRequests.length}`);
  if (consoleErrors.length) console.log('  errors:', consoleErrors.slice(0, 5));
  if (failedRequests.length) console.log('  failed:', failedRequests.slice(0, 5));
  await browser.close();
  server.kill();
}

console.log(`\nRESULT: ${passed} passed, ${failed} failed${failed ? ` (${failures.join(', ')})` : ''}`);
process.exit(failed ? 1 : 0);
