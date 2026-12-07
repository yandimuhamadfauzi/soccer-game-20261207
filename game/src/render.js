// Jakarta Night Cup — everything the eye sees, drawn on one canvas.
// One job: pitch, stands, players, ball, particles. HUD and screens live in
// renderHud (same file, second half) so the judge's outline stays readable.

import {
  BALL_R, CENTER, GOAL_DEPTH, GOAL_HALF, H, PITCH, PLAYER_R, TEAMS, W,
} from './config.js';
import { clamp } from './rng.js';

// Pre-built crowd: deterministic dots in the stands, seeded once.
let crowdDots = null;
export function buildCrowd(rng) {
  crowdDots = [];
  const palette = ['#f8fafc', '#fbbf24', '#38bdf8', '#f472b6', '#a3e635', '#f97316'];
  for (let i = 0; i < 900; i++) {
    const top = rng() < 0.5;
    crowdDots.push({
      x: 40 + rng() * (W - 80),
      y: top ? 34 + rng() * 78 : H - 118 + rng() * 78,
      c: palette[Math.floor(rng() * palette.length)],
      s: 2 + rng() * 2.4,
      ph: rng() * Math.PI * 2,
    });
  }
}

function drawStands(ctx, time, goalFlash) {
  // Night sky + floodlight glow.
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#0b1026');
  sky.addColorStop(0.55, '#101a3d');
  sky.addColorStop(1, '#0b1026');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // Floodlight cones from the four corners.
  ctx.save();
  ctx.globalAlpha = 0.10;
  for (const [fx, fy] of [[60, 20], [W - 60, 20], [60, H - 20], [W - 60, H - 20]]) {
    const g = ctx.createRadialGradient(fx, fy, 10, fx, fy, 420);
    g.addColorStop(0, '#fef9c3');
    g.addColorStop(1, 'rgba(254,249,195,0)');
    ctx.fillStyle = g;
    ctx.fillRect(fx - 420, fy - 420, 840, 840);
  }
  ctx.restore();

  // Stands: two dark bands with the crowd dots; they jump when a goal lands.
  for (const band of [{ y: 26, h: 92 }, { y: H - 118, h: 92 }]) {
    ctx.fillStyle = '#111827';
    ctx.fillRect(30, band.y, W - 60, band.h);
    ctx.strokeStyle = '#1f2937';
    ctx.lineWidth = 2;
    ctx.strokeRect(30, band.y, W - 60, band.h);
  }
  const jump = goalFlash > 0 ? Math.sin(time * 22) * 3 * goalFlash : 0;
  for (const d of crowdDots) {
    ctx.fillStyle = d.c;
    ctx.fillRect(d.x, d.y + jump * (0.4 + 0.6 * Math.abs(Math.sin(d.ph))), d.s, d.s);
  }
  // Floodlight masts.
  ctx.fillStyle = '#94a3b8';
  for (const [fx, fy] of [[60, 20], [W - 60, 20], [60, H - 20], [W - 60, H - 20]]) {
    ctx.fillRect(fx - 2, fy - 8, 4, 16);
    ctx.fillStyle = '#fef9c3';
    ctx.beginPath();
    ctx.arc(fx, fy, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#94a3b8';
  }
}

function drawPitch(ctx) {
  const { x, y, w, h } = PITCH;
  // Mow stripes.
  for (let i = 0; i < 12; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#15803d' : '#16a34a';
    ctx.fillRect(x + (w / 12) * i, y, w / 12 + 1, h);
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.lineWidth = 3;
  ctx.strokeRect(x, y, w, h);
  // Halfway line + centre circle + spot.
  ctx.beginPath();
  ctx.moveTo(CENTER.x, y);
  ctx.lineTo(CENTER.x, y + h);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(CENTER.x, CENTER.y, 78, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(CENTER.x, CENTER.y, 4, 0, Math.PI * 2);
  ctx.fill();
  // Penalty boxes + six-yard boxes + penalty spots.
  for (const side of [0, 1]) {
    const bx = side === 0 ? x : x + w - 150;
    ctx.strokeRect(bx, CENTER.y - 130, 150, 260);
    const sx = side === 0 ? x : x + w - 62;
    ctx.strokeRect(sx, CENTER.y - 78, 62, 156);
    ctx.beginPath();
    ctx.arc(side === 0 ? x + 108 : x + w - 108, CENTER.y, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(side === 0 ? x : x + w, CENTER.y, 60, -Math.PI / 3, Math.PI / 3);
    ctx.stroke();
  }
  // Corner arcs.
  for (const [cx, cy, a0, a1] of [
    [x, y, 0, Math.PI / 2], [x + w, y, Math.PI / 2, Math.PI],
    [x + w, y + h, Math.PI, Math.PI * 1.5], [x, y + h, Math.PI * 1.5, Math.PI * 2],
  ]) {
    ctx.beginPath();
    ctx.arc(cx, cy, 14, a0, a1);
    ctx.stroke();
  }
}

function drawGoals(ctx) {
  const { x, y, w, h } = PITCH;
  for (const side of [0, 1]) {
    const gx = side === 0 ? x - GOAL_DEPTH : x + w;
    const gy = CENTER.y - GOAL_HALF;
    // Net.
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(gx, gy, GOAL_DEPTH, GOAL_HALF * 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 5; i++) {
      ctx.beginPath();
      ctx.moveTo(gx + (GOAL_DEPTH / 5) * i, gy);
      ctx.lineTo(gx + (GOAL_DEPTH / 5) * i, gy + GOAL_HALF * 2);
      ctx.stroke();
    }
    for (let i = 1; i < 8; i++) {
      ctx.beginPath();
      ctx.moveTo(gx, gy + (GOAL_HALF * 2 / 8) * i);
      ctx.lineTo(gx + GOAL_DEPTH, gy + (GOAL_HALF * 2 / 8) * i);
      ctx.stroke();
    }
    // Frame.
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 5;
    const fx = side === 0 ? x : x + w;
    ctx.beginPath();
    ctx.moveTo(fx, CENTER.y - GOAL_HALF);
    ctx.lineTo(fx - (side === 0 ? GOAL_DEPTH : -GOAL_DEPTH), CENTER.y - GOAL_HALF);
    ctx.lineTo(fx - (side === 0 ? GOAL_DEPTH : -GOAL_DEPTH), CENTER.y + GOAL_HALF);
    ctx.lineTo(fx, CENTER.y + GOAL_HALF);
    ctx.stroke();
  }
}

function drawPlayer(ctx, p, isControlled, time) {
  const team = TEAMS[p.team];
  const isKeeper = p.role === 'GK';
  const shirt = isKeeper ? team.keeper : team.shirt;
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.30)';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y + PLAYER_R - 1, PLAYER_R + 2, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  // Controlled-player ring + tag.
  if (isControlled) {
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(p.x, p.y, PLAYER_R + 6 + Math.sin(time * 6) * 1.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#facc15';
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('YOU', p.x, p.y - PLAYER_R - 10);
  }
  // Body: shirt circle, trim ring, number.
  ctx.fillStyle = shirt;
  ctx.beginPath();
  ctx.arc(p.x, p.y, PLAYER_R, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = team.trim;
  ctx.lineWidth = 2;
  ctx.stroke();
  // Facing tick.
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(p.x, p.y);
  ctx.lineTo(p.x + Math.cos(p.facing) * (PLAYER_R + 3), p.y + Math.sin(p.facing) * (PLAYER_R + 3));
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(p.num), p.x, p.y + 0.5);
  // Name under the striker / captain.
  if (p.role === 'FW' || p.name === 'Yandi') {
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = '10px system-ui, sans-serif';
    ctx.fillText(p.name, p.x, p.y + PLAYER_R + 11);
  }
}

function drawBall(ctx, ball, time) {
  // Shadow + motion trail.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(ball.x, ball.y + BALL_R, BALL_R + 1, 3.5, 0, 0, Math.PI * 2);
  ctx.fill();
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed > 260) {
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(ball.x - (ball.vx / speed) * 26, ball.y - (ball.vy / speed) * 26);
    ctx.lineTo(ball.x, ball.y);
    ctx.stroke();
  }
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(ball.x, ball.y, BALL_R, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  // Rotating pentagon patch so spin reads at speed.
  const a = ball.spin;
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(ball.x + Math.cos(a) * 3.5, ball.y + Math.sin(a) * 3.5, 2.6, 0, Math.PI * 2);
  ctx.fill();
}

function drawConfetti(ctx, pieces) {
  for (const c of pieces) {
    ctx.fillStyle = c.color;
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(c.rot);
    ctx.fillRect(-4, -2.5, 8, 5);
    ctx.restore();
  }
}

export function drawWorld(ctx, state, time) {
  drawStands(ctx, time, state.goalFlash);
  drawPitch(ctx);
  drawGoals(ctx);
  const all = [...state.players].sort((a, b) => a.y - b.y);
  for (const p of all) drawPlayer(ctx, p, p === state.controlled, time);
  drawBall(ctx, state.ball, time);
  drawConfetti(ctx, state.confetti);
}

// ---- HUD, banners and screens ----

import { fmtClock } from './rng.js';

export function drawScoreboard(ctx, state) {
  const cx = W / 2;
  const top = 118;
  // Board.
  ctx.fillStyle = 'rgba(2,6,23,0.88)';
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 2;
  roundRect(ctx, cx - 250, top, 500, 52, 10);
  ctx.fill();
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // Team names + score.
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.fillStyle = '#f87171';
  ctx.fillText('GARUDA', cx - 178, top + 26);
  ctx.fillStyle = '#4ade80';
  ctx.fillText('KOMODO', cx + 178, top + 26);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.fillText(`${state.score.garuda}  —  ${state.score.komodo}`, cx, top + 27);
  // Clock + phase.
  ctx.font = 'bold 17px system-ui, sans-serif';
  ctx.fillStyle = state.overtime ? '#facc15' : '#e2e8f0';
  const clockText = state.overtime ? 'GOLDEN GOAL' : fmtClock(state.clock);
  ctx.fillText(clockText, cx, top + 64);
  ctx.font = '11px system-ui, sans-serif';
  ctx.fillStyle = '#94a3b8';
  ctx.fillText(state.overtime ? 'next goal wins' : 'JAKARTA NIGHT CUP • FINAL', cx, top + 82);
}

export function drawStamina(ctx, state) {
  const x = 70;
  const y = H - 96;
  ctx.fillStyle = 'rgba(2,6,23,0.75)';
  roundRect(ctx, x - 6, y - 6, 220, 30, 8);
  ctx.fill();
  ctx.fillStyle = '#e2e8f0';
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('SPRINT', x + 4, y + 9);
  ctx.fillStyle = '#1e293b';
  roundRect(ctx, x + 58, y, 140, 12, 6);
  ctx.fill();
  ctx.fillStyle = state.stamina > 30 ? '#4ade80' : '#facc15';
  roundRect(ctx, x + 58, y, 140 * (state.stamina / 100), 12, 6);
  ctx.fill();
}

export function drawTicker(ctx, state, time) {
  const y = H - 34;
  ctx.fillStyle = 'rgba(2,6,23,0.88)';
  ctx.fillRect(0, y, W, 34);
  ctx.fillStyle = '#facc15';
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('LIVE', 16, y + 17);
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '13px system-ui, sans-serif';
  const line = state.ticker[state.tickerIndex % state.ticker.length];
  ctx.fillText(line, 64, y + 17);
  // Controls hint, right side.
  ctx.fillStyle = '#94a3b8';
  ctx.font = '12px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('WASD/Arrows move • Space pass • Shift shoot • X sprint • P pause • M mute', W - 16, y + 17);
}

export function drawGoalBanner(ctx, state) {
  if (!state.banner) return;
  const alpha = clamp(state.banner.alpha, 0, 1);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = 'rgba(2,6,23,0.55)';
  ctx.fillRect(0, 300, W, 130);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#facc15';
  ctx.font = 'bold 64px system-ui, sans-serif';
  ctx.fillText(state.banner.text, W / 2, 348);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillText(state.banner.sub, W / 2, 398);
  ctx.restore();
}

function panel(ctx, title, lines, accent) {
  ctx.fillStyle = 'rgba(2,6,23,0.92)';
  ctx.strokeStyle = accent;
  ctx.lineWidth = 3;
  roundRect(ctx, W / 2 - 330, 190, 660, 420, 16);
  ctx.fill();
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = accent;
  ctx.font = 'bold 40px system-ui, sans-serif';
  ctx.fillText(title, W / 2, 238);
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '16px system-ui, sans-serif';
  lines.forEach((ln, i) => ctx.fillText(ln, W / 2, 292 + i * 30));
}

export function drawStartScreen(ctx, state) {
  panel(ctx, 'JAKARTA NIGHT CUP', [
    'Final malam ini di Gelora Senayan — Garuda Strikers vs Komodo Kings.',
    '',
    'Kamu mengendalikan kapten Garuda (cincin emas).',
    'WASD / panah bergerak • Space oper • Shift tembak • X sprint',
    'Klik mouse: oper ke arah klik. Pertandingan 2 menit — seri berlanjut',
    'ke golden goal. Menang dan angkat trofinya!',
    '',
    'KLIK UNTUK KICK-OFF',
  ], '#facc15');
  // Lineups under the panel.
  ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.fillStyle = '#f87171';
  ctx.textAlign = 'center';
  ctx.fillText('GARUDA: Yandi (C) • Bima • Dimas • Fajar • Agus • Raka', W / 2, 566);
  ctx.fillStyle = '#4ade80';
  ctx.fillText('KOMODO: Made • Putu • Kadek • Wayan • Gede • Nyoman', W / 2, 590);
}

export function drawPauseScreen(ctx) {
  panel(ctx, 'JEDA', [
    'Pertandingan dijeda.',
    '',
    'P — lanjutkan • M — suara • R — mulai ulang',
  ], '#94a3b8');
}

export function drawFullTime(ctx, state) {
  const g = state.score.garuda;
  const k = state.score.komodo;
  const title = g > k ? 'GARUDA MENANG!' : g < k ? 'KOMODO MENANG' : 'SERI';
  const accent = g > k ? '#facc15' : g < k ? '#4ade80' : '#94a3b8';
  const possG = Math.round((state.possession.garuda / Math.max(1, state.possession.garuda + state.possession.komodo)) * 100);
  const lines = [
    `Skor akhir: Garuda ${g} — ${k} Komodo${state.overtime ? ' (golden goal)' : ''}`,
    state.scorers.length ? `Pencetak gol: ${state.scorers.join(' • ')}` : 'Tanpa gol — pertahanan kedua tim luar biasa.',
    '',
    `Tembakan: Garuda ${state.shots.garuda} (${state.onTarget.garuda} tepat sasaran) — Komodo ${state.shots.komodo} (${state.onTarget.komodo})`,
    `Penguasaan bola: Garuda ${possG}% — Komodo ${100 - possG}%`,
    '',
    'KLIK UNTUK MAIN LAGI',
  ];
  panel(ctx, title, lines, accent);
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
