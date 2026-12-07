// Jakarta Night Cup — the brains of every player the user is not controlling.
// One job: decide where each AI player runs and what the carrier does.

import {
  CENTER, GOAL_HALF, PASS_POWER, PITCH, SHOT_POWER,
} from './config.js';
import { angleTo, clamp, dist } from './rng.js';
import { kickBall } from './physics.js';

function goalX(team) {
  // The goal the team attacks.
  return team === 'garuda' ? PITCH.x + PITCH.w : PITCH.x;
}

function homeSpot(p, ball) {
  // Formation spot, shifted toward the ball: the team shape follows play.
  // The shift is in pitch coordinates, the same for both teams.
  const shift = (ball.x - CENTER.x) * 0.28;
  const hx = p.team === 'garuda'
    ? PITCH.x + p.fx * PITCH.w
    : PITCH.x + PITCH.w - p.fx * PITCH.w;
  const hy = PITCH.y + p.fy * PITCH.h + (ball.y - CENTER.y) * 0.18;
  return { x: clamp(hx + shift * 0.4, PITCH.x + 20, PITCH.x + PITCH.w - 20), y: clamp(hy, PITCH.y + 20, PITCH.y + PITCH.h - 20) };
}

export function nearestTeammate(player, players) {
  let best = null;
  let bestD = Infinity;
  for (const t of players) {
    if (t.team !== player.team || t === player || t.role === 'GK') continue;
    const d = dist(player.x, player.y, t.x, t.y);
    if (d < bestD) { bestD = d; best = t; }
  }
  return best;
}

function teammateAhead(player, players) {
  // A teammate further toward the goal the team attacks, if one is open.
  const gx = goalX(player.team);
  let best = null;
  let bestScore = -Infinity;
  for (const t of players) {
    if (t.team !== player.team || t === player || t.role === 'GK') continue;
    const forward = player.team === 'garuda' ? t.x - player.x : player.x - t.x;
    if (forward < 30) continue;
    const openness = 60 - nearestOpponentDistance(t, players);
    const score = forward + openness;
    if (score > bestScore) { bestScore = score; best = t; }
  }
  return best;
}

function nearestOpponentDistance(player, players) {
  let best = Infinity;
  for (const t of players) {
    if (t.team === player.team) continue;
    best = Math.min(best, dist(player.x, player.y, t.x, t.y));
  }
  return best;
}

function nearestOpponent(player, players) {
  let best = null;
  let bestD = Infinity;
  for (const t of players) {
    if (t.team === player.team) continue;
    const d = dist(player.x, player.y, t.x, t.y);
    if (d < bestD) { bestD = d; best = t; }
  }
  return best;
}

// What the ball carrier does: dribble, pass when pressed, shoot in range.
// A keeper who wins the ball boots it long upfield instead of dribbling.
export function carrierDecision(carrier, ball, players, state, rng) {
  const gx = goalX(carrier.team);
  const gy = CENTER.y;
  if (carrier.role === 'GK') {
    let far = null;
    let farD = -1;
    for (const t of players) {
      if (t.team !== carrier.team || t.role === 'GK') continue;
      const d = carrier.team === 'garuda' ? t.x - carrier.x : carrier.x - t.x;
      if (d > farD) { farD = d; far = t; }
    }
    if (far) {
      kickBall(ball, angleTo(carrier.x, carrier.y, far.x, far.y), PASS_POWER * 1.5);
    } else {
      kickBall(ball, angleTo(carrier.x, carrier.y, gx, gy), PASS_POWER * 1.5);
    }
    return { action: 'clear', x: carrier.x, y: carrier.y };
  }
  const dGoal = dist(carrier.x, carrier.y, gx, gy);
  const pressure = nearestOpponentDistance(carrier, players);
  const target = { x: carrier.x, y: carrier.y };
  let wantShoot = false;
  let wantPass = false;

  if (dGoal < 230 && Math.abs(carrier.y - gy) < 150) {
    // In shooting range: shoot, with a little error so keepers can save some.
    // A team needs a few seconds between shots: no shot spam. On cooldown
    // the carrier keeps dribbling at the goal instead of standing still.
    if (state.time - (state.lastShotAt[carrier.team] || -99) < 6) {
      target.x = carrier.x + (gx - carrier.x) * 0.25;
      target.y = clamp(gy + (carrier.y - gy) * 0.5, PITCH.y + 30, PITCH.y + PITCH.h - 30);
    } else {
      wantShoot = true;
    }
  } else if (pressure < 46) {
    // Pressed: pass to a teammate ahead, or back to safety.
    wantPass = true;
  } else {
    // Dribble toward the goal, veering away from the nearest opponent.
    const opp = nearestOpponent(carrier, players);
    const away = opp ? angleTo(opp.x, opp.y, carrier.x, carrier.y) : 0;
    const toGoal = angleTo(carrier.x, carrier.y, gx, gy);
    const dir = (toGoal + away * 0.35) / 1.35;
    target.x = carrier.x + Math.cos(dir) * 120;
    target.y = clamp(carrier.y + Math.sin(dir) * 120, PITCH.y + 30, PITCH.y + PITCH.h - 30);
  }

  if (wantShoot) {
    const err = (rng() - 0.5) * 64;
    const aim = angleTo(carrier.x, carrier.y, gx, gy + err);
    kickBall(ball, aim, SHOT_POWER * (0.82 + rng() * 0.18));
    state.lastShotAt[carrier.team] = state.time;
    state.shots[carrier.team] += 1;
    state.onTarget[carrier.team] += 1;
    return { action: 'shoot', x: target.x, y: target.y };
  }
  if (wantPass) {
    const mate = teammateAhead(carrier, players) || nearestTeammate(carrier, players);
    if (mate) {
      const aim = angleTo(carrier.x, carrier.y, mate.x, mate.y);
      kickBall(ball, aim, PASS_POWER);
      return { action: 'pass', x: target.x, y: target.y };
    }
  }
  return { action: 'dribble', x: target.x, y: target.y };
}

// Goalkeeper: hold the line, track the ball, charge a close shot — and rush
// out to smother a dribbler who walks into the box.
export function keeperDecision(keeper, ball, state) {
  const ownX = keeper.team === 'garuda' ? PITCH.x + 16 : PITCH.x + PITCH.w - 16;
  const goalCenter = { x: ownX, y: CENTER.y };
  // A dribbler (or a slow loose ball) close to this goal: come and get it.
  const carrier = ball.owner;
  const threat = carrier && carrier.team !== keeper.team
    ? dist(carrier.x, carrier.y, goalCenter.x, goalCenter.y)
    : (!carrier && Math.hypot(ball.vx, ball.vy) < 300
      ? dist(ball.x, ball.y, goalCenter.x, goalCenter.y) : Infinity);
  if (threat < 170) {
    return { x: carrier ? carrier.x : ball.x, y: carrier ? carrier.y : ball.y };
  }
  const closing = ball.owner === null && Math.hypot(ball.vx, ball.vy) > 320
    && Math.abs(ball.x - ownX) < 320;
  const tx = closing ? clamp(ball.x, ownX - 30, ownX + 30) : ownX;
  const ty = closing
    ? clamp(ball.y, CENTER.y - GOAL_HALF + 8, CENTER.y + GOAL_HALF - 8)
    : clamp(CENTER.y + (ball.y - CENTER.y) * 0.32, CENTER.y - GOAL_HALF + 8, CENTER.y + GOAL_HALF - 8);
  return { x: tx, y: ty };
}

// One AI tick for a single player. Returns {x, y, sprint} as a move target.
export function decidePlayer(p, ball, players, state, rng) {
  if (p.role === 'GK') {
    const t = keeperDecision(p, ball, state);
    return { x: t.x, y: t.y, sprint: false };
  }
  const carrier = ball.owner;
  if (carrier === p) {
    const d = carrierDecision(p, ball, players, state, rng);
    return { x: d.x, y: d.y, sprint: false };
  }
  if (carrier && carrier.team === p.team) {
    // Teammate has it: make a run toward the goal.
    const gx = goalX(p.team);
    const spot = homeSpot(p, ball);
    const runX = p.role === 'FW' ? clamp(gx - (p.team === 'garuda' ? 160 : -160), PITCH.x + 60, PITCH.x + PITCH.w - 60) : spot.x;
    return { x: runX, y: spot.y, sprint: p.role === 'FW' };
  }
  if (carrier) {
    // Opponent has it: the two nearest press, the rest hold shape.
    const d = dist(p.x, p.y, carrier.x, carrier.y);
    const chasers = players
      .filter((q) => q.team === p.team && q.role !== 'GK')
      .sort((a, b) => dist(a.x, a.y, carrier.x, carrier.y) - dist(b.x, b.y, carrier.x, carrier.y))
      .slice(0, 2);
    if (chasers.includes(p)) {
      // Press the ball itself, not the carrier: the ball rides ahead of him.
      return { x: ball.x, y: ball.y, sprint: d > 120 };
    }
    const spot = homeSpot(p, ball);
    return { x: spot.x, y: spot.y, sprint: false };
  }
  // Loose ball: the nearest outfield player on each side chases it.
  const chasers = players
    .filter((q) => q.team === p.team && q.role !== 'GK')
    .sort((a, b) => dist(a.x, a.y, ball.x, ball.y) - dist(b.x, b.y, ball.x, ball.y));
  if (chasers[0] === p) {
    return { x: ball.x, y: ball.y, sprint: dist(p.x, p.y, ball.x, ball.y) > 140 };
  }
  const spot = homeSpot(p, ball);
  return { x: spot.x, y: spot.y, sprint: false };
}
