// Jakarta Night Cup — ball and player physics.
// One job: move things, bounce the ball, decide goals and tackles.

import {
  BALL_FRICTION, BALL_MAX_SPEED, BALL_R, CENTER, GOAL_DEPTH, GOAL_HALF,
  PITCH, PLAYER_R, STEAL_COOLDOWN, TACKLE_R, WALK_SPEED, SPRINT_SPEED,
} from './config.js';
import { clamp, dist } from './rng.js';

export function makeBall() {
  return { x: CENTER.x, y: CENTER.y, vx: 0, vy: 0, owner: null, lastTouch: null, spin: 0 };
}

export function kickBall(ball, angle, power) {
  ball.owner = null;
  ball.vx = Math.cos(angle) * power;
  ball.vy = Math.sin(angle) * power;
  ball.spin = (Math.random() - 0.5) * 6;
}

export function moveBall(ball, dt) {
  if (ball.owner) {
    // Dribble: the ball rides just ahead of its carrier.
    const o = ball.owner;
    ball.x = o.x + Math.cos(o.facing) * 20;
    ball.y = o.y + Math.sin(o.facing) * 20;
    ball.vx = o.vx;
    ball.vy = o.vy;
    return;
  }
  const decay = Math.exp(-BALL_FRICTION * dt);
  ball.vx *= decay;
  ball.vy *= decay;
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed > BALL_MAX_SPEED) {
    ball.vx = (ball.vx / speed) * BALL_MAX_SPEED;
    ball.vy = (ball.vy / speed) * BALL_MAX_SPEED;
  }
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  ball.spin += (ball.vx * 0.02 + ball.vy * 0.01) * dt;
  bounceWalls(ball);
}

function bounceWalls(ball) {
  const top = PITCH.y + BALL_R;
  const bottom = PITCH.y + PITCH.h - BALL_R;
  const left = PITCH.x + BALL_R;
  const right = PITCH.x + PITCH.w - BALL_R;
  if (ball.y < top) { ball.y = top; ball.vy = Math.abs(ball.vy) * 0.72; }
  if (ball.y > bottom) { ball.y = bottom; ball.vy = -Math.abs(ball.vy) * 0.72; }
  // Goal lines: bounce unless the ball is inside a goal mouth (a goal is
  // decided by the caller before this runs) or behind the goal line.
  const inMouth = Math.abs(ball.y - CENTER.y) < GOAL_HALF;
  if (ball.x < left && !inMouth) { ball.x = left; ball.vx = Math.abs(ball.vx) * 0.72; }
  if (ball.x > right && !inMouth) { ball.x = right; ball.vx = -Math.abs(ball.vx) * 0.72; }
  // Inside the net: stop the ball softly against the back of the goal.
  if (inMouth) {
    if (ball.x < PITCH.x - GOAL_DEPTH) { ball.x = PITCH.x - GOAL_DEPTH; ball.vx = 0; }
    if (ball.x > PITCH.x + PITCH.w + GOAL_DEPTH) { ball.x = PITCH.x + PITCH.w + GOAL_DEPTH; ball.vx = 0; }
  }
}

// True when the ball has crossed a goal line inside the mouth.
// Returns the team that SCORED. Garuda attacks right (Komodo's keeper
// defends the right goal), Komodo attacks left (Garuda's keeper defends
// the left goal): a ball over the LEFT line is Komodo's goal, over the
// RIGHT line is Garuda's.
export function crossedGoalLine(ball) {
  if (Math.abs(ball.y - CENTER.y) >= GOAL_HALF) return null;
  if (ball.x <= PITCH.x - 2) return 'komodo';
  if (ball.x >= PITCH.x + PITCH.w + 2) return 'garuda';
  return null;
}

// Goal posts: small circles the ball bounces off with a "clank".
export function bouncePosts(ball) {
  const posts = [
    { x: PITCH.x, y: CENTER.y - GOAL_HALF },
    { x: PITCH.x, y: CENTER.y + GOAL_HALF },
    { x: PITCH.x + PITCH.w, y: CENTER.y - GOAL_HALF },
    { x: PITCH.x + PITCH.w, y: CENTER.y + GOAL_HALF },
  ];
  for (const p of posts) {
    const d = dist(ball.x, ball.y, p.x, p.y);
    if (d < BALL_R + 5 && d > 0.01) {
      const nx = (ball.x - p.x) / d;
      const ny = (ball.y - p.y) / d;
      const dot = ball.vx * nx + ball.vy * ny;
      if (dot < 0) {
        ball.vx -= 2 * dot * nx;
        ball.vy -= 2 * dot * ny;
        ball.vx *= 0.8;
        ball.vy *= 0.8;
        return true;
      }
    }
  }
  return false;
}

export function movePlayer(p, tx, ty, dt, sprinting) {
  const dx = tx - p.x;
  const dy = ty - p.y;
  const d = Math.hypot(dx, dy);
  const max = (sprinting ? SPRINT_SPEED : WALK_SPEED) * (p.role === 'GK' ? 0.92 : 1);
  if (d > 2) {
    const want = Math.min(max, d * 6);
    p.vx += ((dx / d) * want - p.vx) * Math.min(1, dt * 10);
    p.vy += ((dy / d) * want - p.vy) * Math.min(1, dt * 10);
    p.facing = Math.atan2(dy, dx);
  } else {
    p.vx *= Math.exp(-8 * dt);
    p.vy *= Math.exp(-8 * dt);
  }
  p.x = clamp(p.x + p.vx * dt, PITCH.x + PLAYER_R, PITCH.x + PITCH.w - PLAYER_R);
  p.y = clamp(p.y + p.vy * dt, PITCH.y + PLAYER_R, PITCH.y + PITCH.h - PLAYER_R);
}

// A defender (or the controlled player) running into the carrier steals the ball.
export function tryTackle(defender, ball, now) {
  if (!ball.owner || ball.owner.team === defender.team) return false;
  if (defender.tackleCd > now) return false;
  if (dist(defender.x, defender.y, ball.x, ball.y) > TACKLE_R) return false;
  defender.tackleCd = now + STEAL_COOLDOWN;
  ball.owner.tackleCd = now + STEAL_COOLDOWN;
  ball.owner = defender;
  ball.lastTouch = defender.team;
  return true;
}

// Keep players from standing on top of each other.
export function separate(players) {
  for (let i = 0; i < players.length; i++) {
    for (let j = i + 1; j < players.length; j++) {
      const a = players[i];
      const b = players[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const min = PLAYER_R * 2 + 2;
      if (d > 0.01 && d < min) {
        const push = (min - d) / 2;
        const nx = dx / d;
        const ny = dy / d;
        a.x -= nx * push; a.y -= ny * push;
        b.x += nx * push; b.y += ny * push;
      }
    }
  }
}
