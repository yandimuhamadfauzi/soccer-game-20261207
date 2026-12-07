// Jakarta Night Cup — shared constants: pitch, teams, match rules, physics.
// One job: every number the rest of the game agrees on lives here.

export const W = 1280;
export const H = 800;

// The pitch: a night pitch under floodlights, goals left and right.
export const PITCH = { x: 70, y: 150, w: 1140, h: 500 };
export const GOAL_HALF = 62; // half the goal mouth height
export const GOAL_DEPTH = 26;
export const CENTER = { x: PITCH.x + PITCH.w / 2, y: PITCH.y + PITCH.h / 2 };

// Match rules.
export const MATCH_SECONDS = 120; // 2:00 on the clock
export const OT_SECONDS = 60; // golden-goal overtime cap, then a draw
export const KICKOFF_COUNTDOWN = 0.9; // seconds the whistle blows before play

// Physics (pixels, seconds).
export const PLAYER_R = 13;
export const BALL_R = 7;
export const WALK_SPEED = 250;
export const SPRINT_SPEED = 335;
export const GK_SPEED = 235;
export const BALL_FRICTION = 0.4; // per second, exponential decay
export const BALL_MAX_SPEED = 820;
export const PASS_POWER = 430;
export const SHOT_POWER = 780;
export const DRIBBLE_OFFSET = 20; // ball sits this far ahead of its carrier
export const TACKLE_R = 34;
export const STEAL_COOLDOWN = 0.7;
export const KICK_COOLDOWN = 0.25;

// Stamina: sprint drains, rest refills.
export const STAMINA_MAX = 100;
export const STAMINA_DRAIN = 34; // per second of sprinting
export const STAMINA_REGEN = 20; // per second while not sprinting

// Teams: Garuda Strikers (home, red/white, attack right) vs Komodo Kings (green).
export const TEAMS = {
  garuda: {
    key: 'garuda', name: 'Garuda Strikers', short: 'GAR', attack: 1,
    shirt: '#e11d48', shorts: '#f8fafc', socks: '#e11d48', trim: '#ffffff',
    keeper: '#facc15',
  },
  komodo: {
    key: 'komodo', name: 'Komodo Kings', short: 'KOM', attack: -1,
    shirt: '#16a34a', shorts: '#052e16', socks: '#16a34a', trim: '#bbf7d0',
    keeper: '#38bdf8',
  },
};

// Squad numbers and home spots (fractions of the pitch, 0..1 from own goal).
// 5 outfield + 1 keeper per side.
export const SQUAD = [
  { role: 'GK', num: 1, fx: 0.04, fy: 0.5 },
  { role: 'DF', num: 2, fx: 0.22, fy: 0.22 },
  { role: 'DF', num: 3, fx: 0.22, fy: 0.78 },
  { role: 'MF', num: 4, fx: 0.45, fy: 0.32 },
  { role: 'MF', num: 5, fx: 0.45, fy: 0.68 },
  { role: 'FW', num: 9, fx: 0.66, fy: 0.5 },
];

// Squad order is GK, DF, DF, MF, MF, FW — index 5 is the captain striker.
export const PLAYER_NAMES = {
  garuda: ['Raka', 'Bima', 'Dimas', 'Fajar', 'Agus', 'Yandi'],
  komodo: ['Made', 'Putu', 'Kadek', 'Wayan', 'Gede', 'Nyoman'],
};

// Commentary lines the ticker cycles through.
export const TICKER_LINES = [
  'Jakarta Night Cup — final malam ini di Gelora Senayan, 40.000 penonton memadati stadion.',
  'Garuda Strikers belum pernah kalah di kandang musim ini.',
  'Komodo Kings datang dengan rekor 12 laga tanpa kebobolan dari bola mati.',
  'Wasit malam ini: wasit muda asal Bandung, baru pertama memimpin final.',
  'Cuaca cerah, rumput dalam kondisi sempurna untuk sepak bola cepat.',
];
