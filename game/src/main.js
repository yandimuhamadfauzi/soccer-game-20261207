// Jakarta Night Cup — the match itself: state, input, scoring, the loop.
// One job: run the game. Rendering lives in render.js, brains in ai.js.

import {
  BALL_R, CENTER, MATCH_SECONDS, OT_SECONDS, PASS_POWER, PITCH,
  PLAYER_NAMES, PLAYER_R, SHOT_POWER, SQUAD, STAMINA_DRAIN, STAMINA_MAX,
  STAMINA_REGEN, TEAMS, W, H,
} from './config.js';
import { dist, fmtClock, mulberry32, pick } from './rng.js';
import { SoundBank } from './audio.js';
import {
  bouncePosts, crossedGoalLine, kickBall, makeBall, moveBall,
  movePlayer, separate, tryTackle,
} from './physics.js';
import { decidePlayer, nearestTeammate } from './ai.js';
import {
  buildCrowd, drawFullTime, drawGoalBanner, drawPauseScreen, drawScoreboard,
  drawStamina, drawStartScreen, drawTicker, drawWorld,
} from './render.js';

const params = new URLSearchParams(location.search);
const SEED = Number(params.get('seed') || 7);
const SHOT = params.get('shot');
const DEMO = params.get('demo') === '1';

export function buildState() {
  const rng = mulberry32(SEED);
  buildCrowd(mulberry32(SEED + 99));
  const players = [];
  for (const teamKey of ['garuda', 'komodo']) {
    SQUAD.forEach((slot, i) => {
      const fx = teamKey === 'garuda' ? slot.fx : 1 - slot.fx;
      players.push({
        team: teamKey,
        role: slot.role,
        num: slot.num,
        name: PLAYER_NAMES[teamKey][i],
        x: PITCH.x + fx * PITCH.w,
        y: PITCH.y + slot.fy * PITCH.h,
        vx: 0, vy: 0,
        fx: slot.fx, fy: slot.fy,
        facing: teamKey === 'garuda' ? 0 : Math.PI,
        tackleCd: 0,
        kickCd: 0,
      });
    });
  }
  return {
    mode: 'start',
    time: 0,
    clock: MATCH_SECONDS,
    overtime: false,
    otClock: OT_SECONDS,
    score: { garuda: 0, komodo: 0 },
    players,
    ball: makeBall(),
    controlled: null,
    stamina: STAMINA_MAX,
    staminaLocked: false,
    possession: { garuda: 0, komodo: 0 },
    shots: { garuda: 0, komodo: 0 },
    onTarget: { garuda: 0, komodo: 0 },
    saves: { garuda: 0, komodo: 0 },
    scorers: [],
    ticker: [
      'Jakarta Night Cup — final malam ini di Gelora Senayan, 40.000 penonton memadati stadion.',
      'Garuda Strikers belum pernah kalah di kandang musim ini.',
      'Komodo Kings datang dengan rekor 12 laga tanpa kebobolan dari bola mati.',
    ],
    tickerIndex: 0,
    tickerTimer: 0,
    banner: null,
    bannerTimer: 0,
    confetti: [],
    goalFlash: 0,
    kickoffTeam: 'garuda',
    kickoffTimer: 0,
    rng,
    sounds: new SoundBank(),
    muted: false,
    demo: DEMO,
    clockScale: DEMO ? 8 : 1,
    lastPostHit: 0,
    lastShotAt: { garuda: -99, komodo: -99 },
    shotReady: false,
  };
}

export function homePositions(state) {
  for (const p of state.players) {
    const fx = p.team === 'garuda' ? p.fx : 1 - p.fx;
    p.x = PITCH.x + fx * PITCH.w;
    p.y = PITCH.y + p.fy * PITCH.h;
    p.vx = 0;
    p.vy = 0;
    p.facing = p.team === 'garuda' ? 0 : Math.PI;
  }
}

export function startMatch(state) {
  homePositions(state);
  state.ball = makeBall();
  const fw = state.players.find((p) => p.team === state.kickoffTeam && p.role === 'FW');
  fw.x = CENTER.x - (state.kickoffTeam === 'garuda' ? 26 : -26);
  fw.y = CENTER.y;
  state.ball.owner = fw;
  state.ball.lastTouch = state.kickoffTeam;
  // Kick-off grace: nobody can be tackled for the first touch.
  for (const p of state.players) p.tackleCd = state.time + 1.2;
  state.controlled = state.players.find((p) => p.team === 'garuda' && p.role === 'FW');
  state.mode = 'play';
  state.kickoffTimer = 0;
  state.sounds.whistle();
  state.sounds.startMurmur();
  pushTicker(state, `Kick-off! ${TEAMS[state.kickoffTeam].name} memulai babak ini.`);
}

function pushTicker(state, line) {
  state.ticker.unshift(line);
  if (state.ticker.length > 8) state.ticker.length = 8;
  state.tickerIndex = 0;
  state.tickerTimer = 0;
}

function spawnConfetti(state, scoringTeam) {
  // Confetti bursts from the goal the scoring team just attacked: Garuda
  // scores in the right goal, Komodo in the left.
  const gx = scoringTeam === 'garuda' ? PITCH.x + PITCH.w : PITCH.x;
  const colors = ['#facc15', '#f87171', '#4ade80', '#38bdf8', '#f472b6', '#ffffff'];
  for (let i = 0; i < 130; i++) {
    state.confetti.push({
      x: gx + (state.rng() - 0.5) * 60,
      y: CENTER.y + (state.rng() - 0.5) * 120,
      vx: (state.rng() - 0.5) * 320 + (scoringTeam === 'garuda' ? -160 : 160),
      vy: -120 - state.rng() * 260,
      rot: state.rng() * Math.PI * 2,
      vr: (state.rng() - 0.5) * 12,
      color: colors[Math.floor(state.rng() * colors.length)],
      life: 1.6 + state.rng() * 0.8,
    });
  }
}

function onGoal(state, team) {
  const scorer = state.ball.lastTouch === team
    ? state.players.find((p) => p === state.ball.owner)
    : null;
  const scorerName = scorer ? scorer.name : pick(state.rng, PLAYER_NAMES[team]);
  state.score[team] += 1;
  const minute = Math.max(1, Math.round((MATCH_SECONDS - state.clock) / 60 * 90 / 2 + 1));
  state.scorers.push(`${scorerName} ${minute}'`);
  state.mode = 'goal';
  state.bannerTimer = 2.4;
  state.banner = {
    text: 'GOAL!',
    sub: `${scorerName} mencetak gol untuk ${TEAMS[team].name} — ${state.score.garuda}-${state.score.komodo}`,
    alpha: 1,
  };
  state.goalFlash = 1;
  state.kickoffTeam = team === 'garuda' ? 'komodo' : 'garuda';
  spawnConfetti(state, team);
  state.sounds.roar();
  pushTicker(state, `GOOOL! ${scorerName} (${TEAMS[team].name}) — skor ${state.score.garuda}-${state.score.komodo}.`);
}

function endMatch(state) {
  state.mode = 'fulltime';
  state.banner = null;
  state.sounds.whistle(true);
  const g = state.score.garuda;
  const k = state.score.komodo;
  pushTicker(state, g > k
    ? `FULL TIME — Garuda Strikers juara Jakarta Night Cup ${g}-${k}!`
    : g < k
      ? `FULL TIME — Komodo Kings menang ${k}-${g} di Gelora Senayan.`
      : 'FULL TIME — skor imbang, trofi dibagi malam ini.');
}

// ---- input ----

const keys = new Set();
let clickPass = null;

export function bindInput(state, canvas) {
  addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
    keys.add(e.key.toLowerCase());
    if (e.key === 'p' || e.key === 'P') togglePause(state);
    if (e.key === 'm' || e.key === 'M') toggleMute(state);
    if ((e.key === 'r' || e.key === 'R') && (state.mode === 'pause' || state.mode === 'fulltime')) restart(state);
    if (e.key === ' ' && state.mode === 'play') doPass(state);
    if ((e.key === 'Shift') && state.mode === 'play') doShoot(state);
  });
  addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  canvas.addEventListener('mousedown', (e) => {
    state.sounds.ensure();
    if (state.mode === 'start') { startMatch(state); return; }
    if (state.mode === 'fulltime') { restart(state); return; }
    if (state.mode !== 'play') return;
    const rect = canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) * (W / rect.width);
    const y = (e.clientY - rect.top) * (H / rect.height);
    clickPass = { x, y };
  });
  canvas.addEventListener('click', () => {
    if (state.mode === 'play' && clickPass) {
      doClickPass(state, clickPass);
      clickPass = null;
    }
  });
}

function togglePause(state) {
  if (state.mode === 'play') { state.mode = 'pause'; state.sounds.click(); }
  else if (state.mode === 'pause') { state.mode = 'play'; state.sounds.click(); }
}

function toggleMute(state) {
  state.muted = !state.muted;
  state.sounds.setMuted(state.muted);
}

function restart(state) {
  state.score = { garuda: 0, komodo: 0 };
  state.clock = MATCH_SECONDS;
  state.overtime = false;
  state.otClock = OT_SECONDS;
  state.scorers = [];
  state.shots = { garuda: 0, komodo: 0 };
  state.onTarget = { garuda: 0, komodo: 0 };
  state.possession = { garuda: 0, komodo: 0 };
  state.kickoffTeam = 'garuda';
  state.confetti = [];
  state.banner = null;
  startMatch(state);
}

function inputVector() {
  let x = 0;
  let y = 0;
  if (keys.has('a') || keys.has('arrowleft')) x -= 1;
  if (keys.has('d') || keys.has('arrowright')) x += 1;
  if (keys.has('w') || keys.has('arrowup')) y -= 1;
  if (keys.has('s') || keys.has('arrowdown')) y += 1;
  if (x === 0 && y === 0) return null;
  const len = Math.hypot(x, y);
  return { x: x / len, y: y / len };
}

function doPass(state) {
  const me = state.controlled;
  if (!me || state.ball.owner !== me || me.kickCd > state.time) return;
  const mate = nearestTeammate(me, state.players);
  if (!mate) return;
  const ang = Math.atan2(mate.y - me.y, mate.x - me.x);
  kickBall(state.ball, ang, PASS_POWER);
  state.ball.ignorePlayer = me;
  state.ball.ignoreUntil = state.time + 0.35;
  me.kickCd = state.time + 0.25;
  state.sounds.kick(0.4);
}

function doClickPass(state, pt) {
  const me = state.controlled;
  if (!me || state.ball.owner !== me || me.kickCd > state.time) return;
  let best = null;
  let bestD = Infinity;
  for (const t of state.players) {
    if (t.team !== 'garuda' || t === me || t.role === 'GK') continue;
    const d = dist(t.x, t.y, pt.x, pt.y);
    if (d < bestD) { bestD = d; best = t; }
  }
  if (!best) return;
  const ang = Math.atan2(best.y - me.y, best.x - me.x);
  kickBall(state.ball, ang, PASS_POWER);
  state.ball.ignorePlayer = me;
  state.ball.ignoreUntil = state.time + 0.35;
  me.kickCd = state.time + 0.25;
  state.sounds.kick(0.4);
}

function doShoot(state) {
  const me = state.controlled;
  if (!me || state.ball.owner !== me || me.kickCd > state.time) return;
  const gx = PITCH.x + PITCH.w;
  const err = (state.rng() - 0.5) * 36;
  const ang = Math.atan2(CENTER.y + err - me.y, gx - me.x);
  kickBall(state.ball, ang, SHOT_POWER);
  state.ball.ignorePlayer = me;
  state.ball.ignoreUntil = state.time + 0.3;
  me.kickCd = state.time + 0.3;
  state.lastShotAt.garuda = state.time;
  state.shots.garuda += 1;
  state.onTarget.garuda += 1;
  state.sounds.kick(1);
}

// ---- match step ----

function trySave(state) {
  const ball = state.ball;
  if (ball.owner) return;
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed < 420) return;
  if (state.time - (state.lastSaveAt || -99) < 1.2) return;
  for (const gk of state.players.filter((p) => p.role === 'GK')) {
    if (gk.team === ball.lastTouch) continue;
    if (dist(ball.x, ball.y, gk.x, gk.y) > 52) continue;
    // Only when the ball is flying at this keeper's goal.
    const towardGoal = gk.team === 'garuda' ? ball.vx < 0 : ball.vx > 0;
    if (!towardGoal) continue;
    if (state.rng() > 0.5) continue;
    state.lastSaveAt = state.time;
    state.saves[gk.team] = (state.saves[gk.team] || 0) + 1;
    const away = Math.atan2(ball.y - CENTER.y, ball.x - gk.x) + (state.rng() - 0.5) * 1.2;
    ball.vx = Math.cos(away) * speed * 0.5;
    ball.vy = Math.sin(away) * speed * 0.5;
    state.sounds.gasp();
    pushTicker(state, `Penyelamatan gemilang dari kiper ${TEAMS[gk.team].name}!`);
    return;
  }
}

function tryPickup(state) {
  const ball = state.ball;
  if (ball.owner) return;
  const speed = Math.hypot(ball.vx, ball.vy);
  // A pass arrives at ~430 px/s and must be receivable; only a full-power
  // shot (780) is too hot for an outfield player to trap.
  if (speed > 520) return;
  let best = null;
  let bestD = Infinity;
  for (const p of state.players) {
    if (state.time < (ball.ignoreUntil || 0) && p === ball.ignorePlayer) continue;
    const d = dist(p.x, p.y, ball.x, ball.y);
    if (d < bestD) { bestD = d; best = p; }
  }
  if (best && bestD < PLAYER_R + BALL_R + 4) {
    ball.owner = best;
    ball.lastTouch = best.team;
    ball.vx = 0;
    ball.vy = 0;
  }
}

function switchControl(state) {
  if (state.demo) return;
  const ball = state.ball;
  let target = null;
  if (ball.owner && ball.owner.team === 'garuda' && ball.owner.role !== 'GK') {
    target = ball.owner;
  } else {
    let bestD = Infinity;
    for (const p of state.players) {
      if (p.team !== 'garuda' || p.role === 'GK') continue;
      const d = dist(p.x, p.y, ball.x, ball.y);
      if (d < bestD) { bestD = d; target = p; }
    }
  }
  if (target && target !== state.controlled) state.controlled = target;
}

function stepPlay(state, dt) {
  // Clock.
  state.clock -= dt;
  if (state.clock <= 0) {
    if (!state.overtime && state.score.garuda === state.score.komodo) {
      state.overtime = true;
      state.otClock = OT_SECONDS;
      state.clock = OT_SECONDS;
      pushTicker(state, 'Imbang di waktu normal — GOLDEN GOAL! Gol berikutnya menang.');
      state.sounds.whistle();
    } else if (state.overtime) {
      // Golden-goal overtime expired with no goal: the draw stands.
      endMatch(state);
      return;
    } else {
      endMatch(state);
      return;
    }
  }
  if (state.overtime) state.otClock = state.clock;

  // Possession + ticker rotation.
  if (state.ball.owner) state.possession[state.ball.owner.team] += dt;
  state.tickerTimer += dt;
  if (state.tickerTimer > 4) {
    state.tickerTimer = 0;
    state.tickerIndex = (state.tickerIndex + 1) % state.ticker.length;
  }

  // Control switching, then move everyone.
  switchControl(state);
  const vec = inputVector();
  const sprinting = keys.has('x') && vec !== null;
  for (const p of state.players) {
    if (p === state.controlled && vec && !state.demo) {
      const isSprint = sprinting && state.stamina > 0 && !state.staminaLocked;
      movePlayer(p, p.x + vec.x * 120, p.y + vec.y * 120, dt, isSprint);
      if (isSprint) {
        state.stamina = Math.max(0, state.stamina - STAMINA_DRAIN * dt);
        if (state.stamina <= 0) state.staminaLocked = true;
      }
    } else {
      const d = decidePlayer(p, state.ball, state.players, state, state.rng);
      movePlayer(p, d.x, d.y, dt, d.sprint);
    }
  }
  if (!sprinting || !vec) {
    state.stamina = Math.min(STAMINA_MAX, state.stamina + STAMINA_REGEN * dt);
    if (state.stamina > 25) state.staminaLocked = false;
  }

  // Ball + events.
  moveBall(state.ball, dt);
  if (bouncePosts(state.ball) && state.time - state.lastPostHit > 1) {
    state.lastPostHit = state.time;
    state.sounds.kick(0.25);
    pushTicker(state, 'Kena tiang gawang! Stadion menahan napas.');
  }
  trySave(state);
  const scorer = crossedGoalLine(state.ball);
  if (scorer) {
    onGoal(state, scorer);
    return;
  }
  tryPickup(state);
  for (const p of state.players) {
    if (tryTackle(p, state.ball, state.time) && p === state.controlled) {
      state.sounds.kick(0.3);
    }
  }
  separate(state.players);
}

function stepGoal(state, dt) {
  state.bannerTimer -= dt;
  state.goalFlash = Math.max(0, state.goalFlash - dt * 0.5);
  if (state.bannerTimer <= 0) {
    state.banner = null;
    // A golden goal ends the match; a regulation goal restarts with a kick-off.
    if (state.overtime) endMatch(state);
    else startMatch(state);
  }
}

function stepConfetti(state, dt) {
  for (const c of state.confetti) {
    c.vy += 480 * dt;
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    c.rot += c.vr * dt;
    c.life -= dt;
  }
  state.confetti = state.confetti.filter((c) => c.life > 0 && c.y < H + 20);
}

function step(state, dt) {
  state.time += dt;
  if (state.mode === 'play') stepPlay(state, dt);
  else if (state.mode === 'goal') stepGoal(state, dt);
  stepConfetti(state, dt);
  if (state.goalFlash > 0 && state.mode !== 'goal') state.goalFlash = Math.max(0, state.goalFlash - dt * 0.4);
}

// ---- shot staging (deterministic scenes for the screenshots) ----

function stageShot(state, shot) {
  if (shot === 'kickoff') {
    startMatch(state);
    return;
  }
  if (shot === 'attack') {
    startMatch(state);
    state.score.garuda = 1;
    state.clock = 72.4;
    const fw = state.players.find((p) => p.team === 'garuda' && p.role === 'FW');
    fw.x = 1050; fw.y = 380; fw.facing = 0;
    state.ball.owner = fw;
    state.ball.lastTouch = 'garuda';
    state.controlled = fw;
    for (const p of state.players.filter((p) => p.team === 'komodo' && p.role === 'DF')) {
      p.x = 1080 + (p.num === 2 ? -30 : 40);
      p.y = p.num === 2 ? 330 : 430;
    }
    pushTicker(state, 'Garuda menyerang! Yandi membawa bola ke kotak penalti Komodo.');
    return;
  }
  if (shot === 'goal') {
    startMatch(state);
    state.clock = 84;
    const fw = state.players.find((p) => p.team === 'garuda' && p.role === 'FW');
    fw.x = PITCH.x + PITCH.w - 40;
    fw.y = CENTER.y;
    state.ball.owner = fw;
    state.ball.lastTouch = 'garuda';
    onGoal(state, 'garuda');
    return;
  }
  if (shot === 'fulltime') {
    startMatch(state);
    state.score.garuda = 2;
    state.score.komodo = 1;
    state.shots = { garuda: 8, komodo: 5 };
    state.onTarget = { garuda: 5, komodo: 3 };
    state.possession = { garuda: 65, komodo: 55 };
    state.scorers = ["Yandi 34'", "Made 61'", "Bima 88'"];
    state.clock = 0;
    endMatch(state);
  }
}

// ---- boot ----

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const state = buildState();
window.__jakarta = { state, startMatch, restart, fmtClock };
bindInput(state, canvas);

if (SHOT) stageShot(state, SHOT);
else if (DEMO) startMatch(state);

let last = performance.now();
let acc = 0;
function frame(now) {
  const rawDt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (state.mode === 'play' || state.mode === 'goal') {
    acc += rawDt * state.clockScale;
    const fixed = 1 / 60;
    let guard = 0;
    while (acc >= fixed && guard++ < 8) {
      step(state, fixed);
      acc -= fixed;
    }
  }
  ctx.clearRect(0, 0, W, H);
  drawWorld(ctx, state, state.time);
  if (state.mode !== 'start') {
    drawScoreboard(ctx, state);
    drawStamina(ctx, state);
    drawTicker(ctx, state, state.time);
  }
  if (state.mode === 'goal') drawGoalBanner(ctx, state);
  if (state.mode === 'start') drawStartScreen(ctx, state);
  if (state.mode === 'pause') drawPauseScreen(ctx);
  if (state.mode === 'fulltime') drawFullTime(ctx, state);
  if (SHOT && !state.shotReady) {
    state.shotReady = true;
    window.__shotReady = true;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
