// Dificultad "Superate": aprende cómo juega cada persona y prepara un rival contra sus puntos débiles.
// El rival corre, salta y golpea igual que cualquiera: solo cambian sus reflejos y sus decisiones.

export const SUPERATE = 'superate';
export const SUPERATE_LABEL = 'Superate';

const ATTACKS = ['patada', 'onda', 'gancho', 'hielo'];
const PLATFORMS = ['static', 'moving', 'crumble', 'bounce', 'boost', 'spinner'];
const COUNTERS = ['games', 'wins', 'time', 'idle', 'edge', 'air', 'kicks', 'powers', 'falls'];
const NAMES = { patada: 'las patadas', onda: 'la onda', gancho: 'el gancho', hielo: 'el hielo' };
const PLATFORM_NAMES = { static: 'plataformas fijas', moving: 'plataformas móviles', crumble: 'plataformas que se derrumban', bounce: 'trampolines', boost: 'turbos', spinner: 'barras giratorias' };
const MEMORY = 0.75; // cuánto pesa lo anterior frente a la última partida
const START_RATING = 0.4;

const table = (keys, from) => Object.fromEntries(keys.map((k) => [k, number(from?.[k])]));
const number = (v) => (Number.isFinite(v) ? Math.max(0, Math.min(1e6, v)) : 0);
const clamp01 = (v) => Math.max(0, Math.min(1, v));

// Lo que se observa de una persona durante una partida.
export const emptyStats = () => ({ ...table(COUNTERS), hits: table(ATTACKS), downs: table(ATTACKS), types: table(PLATFORMS), last: null });

function sanitizeMode(raw) {
  const rating = Number.isFinite(raw?.rating) ? clamp01(raw.rating) : START_RATING;
  return { ...table(COUNTERS, raw), rating, hits: table(ATTACKS, raw?.hits), downs: table(ATTACKS, raw?.downs), types: table(PLATFORMS, raw?.types) };
}

// El perfil llega del navegador: se limpia antes de usarlo.
export const sanitizeProfile = (raw) => ({ sky: sanitizeMode(raw?.sky), war: sanitizeMode(raw?.war) });

// Suma una partida al perfil. `won` es null si no fue contra el rival de Superate.
export function recordMatch(profile, mode, stats, won) {
  const next = sanitizeProfile(profile);
  const old = next[mode];
  const add = (a, b) => Math.round((a * MEMORY + b) * 100) / 100;
  for (const key of COUNTERS) if (key !== 'games' && key !== 'wins') old[key] = add(old[key], stats[key]);
  for (const [name, keys] of [['hits', ATTACKS], ['downs', ATTACKS], ['types', PLATFORMS]]) {
    for (const key of keys) old[name][key] = add(old[name][key], stats[name][key]);
  }
  old.games++;
  if (won !== null) {
    if (won) old.wins++;
    // Si ganas, el rival aprieta mucho más; si pierdes, afloja un poco para que puedas superarlo.
    old.rating = Math.round(clamp01(old.rating + (won ? 0.12 : -0.04)) * 100) / 100;
  }
  return next;
}

// El plan del rival a partir de lo aprendido.
export function analyze(profile, mode) {
  const m = sanitizeProfile(profile)[mode];
  const level = m.rating;
  const share = (v) => (m.time > 0 ? v / m.time : 0);
  // Cuanto más veces te ha tirado un ataque por cada vez que te alcanza, antes lo usa.
  const score = (k) => (m.downs[k] + 1) / (m.hits[k] + 2);
  const prefer = ['onda', 'hielo', 'gancho'].sort((a, b) => score(b) - score(a));
  const edgy = share(m.edge) > 0.25;
  const camper = share(m.idle) > 0.3;
  const jumper = share(m.air) > 0.3;
  const aggressive = m.time > 20 && (m.kicks / m.time) * 60 > 12;
  const weakType = PLATFORMS.filter((k) => m.types[k] >= 1).sort((a, b) => m.types[b] - m.types[a])[0] ?? null;
  const worst = ATTACKS.filter((k) => m.downs[k] >= 0.7).sort((a, b) => m.downs[b] - m.downs[a])[0];

  const weak = [];
  if (worst) weak.push(`te tiran ${NAMES[worst]}`);
  if (mode === 'war' && edgy) weak.push('juegas cerca del borde');
  if (mode === 'sky' && weakType) weak.push(`fallas en ${PLATFORM_NAMES[weakType]}`);
  if (camper) weak.push('te quedas quieto');
  if (jumper) weak.push('saltas mucho');
  if (aggressive) weak.push('atacas de frente');

  return {
    level,
    games: Math.round(m.games),
    wins: Math.round(m.wins),
    prefer,
    flank: aggressive,
    weakType,
    weak,
    skill: {
      reaction: 0.16 * (1 - level),
      mistake: 0.02 * (1 - level),
      kickDelay: 0.4 - 0.36 * level,
      powerDelay: 24 - 15 * level,
    },
  };
}
