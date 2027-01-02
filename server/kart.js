// Sala de kartings: carrera a vueltas. Cada persona simula su kart en su navegador; los bots, aquí.
import { Room } from './room.js';
import { DIFFICULTIES } from '../shared/constants.js';
import { buildTrack, TRACKS } from '../shared/kartrack.js';
import {
  KART, KART_SKILLS, createKartBody, placeKart, stepKart, kartLost, bumpKart, botDrive, crossedGate, raceScore, bumpShare,
} from '../shared/kart.js';

const LAPS = [1, 3, 5];
const CHASE_SECONDS = 30; // margen para el resto cuando llega el primero

export class KartRoom extends Room {
  constructor(code, isPublic, onEmpty, options = {}, timers) {
    super(code, isPublic, onEmpty, { maxPlayers: 8, matchSeconds: 420, ...options }, timers);
    this.game = 'kart';
    this.level = 'islas';
    this.points = 3; // vueltas
    this.course = this.makeCourse();
  }

  makeCourse() {
    const track = buildTrack(this.level);
    // finishIndex: controles que hay que cruzar para terminar (lo usa el ranking común).
    return { track, finishIndex: track.gates.length * (this.points ?? 3) };
  }

  configure(msg) {
    if (Object.hasOwn(TRACKS, msg.level)) this.level = msg.level;
    if (Object.hasOwn(DIFFICULTIES, msg.difficulty)) this.difficulty = msg.difficulty;
    if (LAPS.includes(msg.points)) this.points = msg.points;
    if (Number.isFinite(msg.bots)) this.setBots(msg.bots);
    this.course = this.makeCourse();
    this.broadcastRoom();
  }

  spawnBot() {} // los karts se colocan en la parrilla, más abajo

  startCountdown() {
    this.firstFinish = undefined;
    // La sala se anuncia una sola vez, ya con la parrilla puesta.
    this.preparing = true;
    super.startCountdown();
    this.preparing = false;
    const { track } = this.course;
    const n = track.samples.length;
    for (const p of this.players.values()) {
      // Parrilla de salida: de dos en dos, detrás de la línea.
      const index = (track.gates[0] - 2 - Math.floor(p.slot / 2) * 4 + n) % n;
      p.grid = { i: index, side: p.slot % 2 ? 1.7 : -1.7 };
      p.k = null;
      p.mark = null;
      if (p.bot) {
        p.body = createKartBody(p.look.kart);
        placeKart(p.body, track, p.grid.i, p.grid.side);
        p.lane = ((p.slot % 3) - 1) * 1.4;
        p.pos = p.body.p;
        p.k = pack(p.body);
      }
    }
    this.broadcastRoom();
  }

  broadcastRoom() {
    if (!this.preparing) super.broadcastRoom();
  }

  handle(player, msg) {
    if (msg.t === 'kstate') return this.onKart(player, msg);
    if (msg.t === 'kgate') return this.onGate(player, msg.n);
    if (msg.t === 'kick' || msg.t === 'power') return undefined;
    return super.handle(player, msg);
  }

  // Estado que envía cada persona: [x, y, z, qx, qy, qz, qw, vx, vy, vz, volante, marcas].
  onKart(player, msg) {
    if (!this.isRacing(player) || !Array.isArray(msg.k) || msg.k.length !== 12 || !msg.k.every(Number.isFinite)) return;
    player.k = msg.k;
    player.pos = msg.k.slice(0, 3);
  }

  onGate(player, passed) {
    if (this.phase !== 'playing' || !this.isRacing(player) || passed !== player.progress + 1 || !player.pos) return;
    const { track, finishIndex } = this.course;
    // El kart declarado debe estar de verdad junto a ese control.
    const sample = track.samples[track.gates[passed % track.gates.length]];
    if (Math.hypot(player.pos[0] - sample.p[0], player.pos[1] - sample.p[1], player.pos[2] - sample.p[2]) > 45) return;
    const now = this.elapsed();
    player.progress = passed;
    player.progressAt = now;
    if (passed >= finishIndex) {
      player.finishedAt = now;
      this.firstFinish ??= now;
      this.feed(`¡${player.name} llegó a la meta!`, 'finish');
      this.broadcast({ t: 'finished', id: player.id, time: now });
    } else if (passed % track.gates.length === 0) {
      const lap = passed / track.gates.length + 1;
      this.feed(`${player.name}: vuelta ${lap}/${this.points}`, 'checkpoint');
    }
    this.broadcastRoom();
    this.checkRoundOver();
  }

  stepBots(dt) {
    const { track } = this.course;
    const t = this.elapsed();
    const steps = Math.round(dt / KART.step);
    const all = [...this.players.values()].filter((p) => !p.spectator && p.k);
    const skill = KART_SKILLS[this.difficulty];
    for (let n = 0; n < steps; n++) {
      for (const bot of all) {
        if (!bot.bot) continue;
        const { body } = bot;
        // Al llegar sigue rodando despacio, sin molestar.
        const others = all.filter((o) => o !== bot).map((o) => (o.bot ? o.body.p : o.k));
        const input = bot.finishedAt === null ? botDrive(body, track, skill, bot.lane, t, others) : { ...botDrive(body, track, KART_SKILLS.facil, 2, t, others), boost: false };
        stepKart(body, input, track);
        for (const other of all) {
          if (other !== bot) bumpKart(body, other.bot ? other.body.p : other.k.slice(0, 3), other.bot ? other.body.v : other.k.slice(7, 10), bumpShare(body.stats.mass, other.look.kart.weight) * (other.bot ? 1 : 0.7));
        }
        if (bot.finishedAt === null && crossedGate(track, body, bot.progress)) {
          bot.pos = body.p;
          this.onGate(bot, bot.progress + 1);
          if (this.phase !== 'playing') return;
        }
        if (kartLost(body, track) || (t > 5 && this.stalled(bot, t))) {
          placeKart(body, track, track.gates[bot.progress % track.gates.length], bot.lane, KART.respawnSpeed);
          bot.falls++;
          bot.mark = null;
        }
      }
    }
    for (const bot of all) {
      if (!bot.bot) continue;
      bot.pos = bot.body.p;
      bot.k = pack(bot.body);
    }
  }

  // Un bot que en 4 s apenas ha avanzado está atrancado, aunque vaya y venga.
  stalled(bot, t) {
    const n = this.course.track.samples.length;
    if (!bot.mark) bot.mark = { i: bot.body.hint, t };
    if (t - bot.mark.t < 4) return false;
    const advance = (bot.body.hint - bot.mark.i + n) % n;
    bot.mark = { i: bot.body.hint, t };
    return advance < 10 || advance > n / 2;
  }

  endRound() {
    const { track } = this.course;
    // Los que no llegaron se ordenan por lo recorrido, incluido el tramo a medias.
    for (const p of this.players.values()) {
      if (p.finishedAt === null && p.k) p.score = raceScore(track, p.progress, p.bot ? p.body.hint : nearestGateHint(track, p));
    }
    super.endRound();
  }

  ranking(a, b) {
    if (a.finishedAt !== null || b.finishedAt !== null) return (a.finishedAt ?? Infinity) - (b.finishedAt ?? Infinity);
    return (b.score ?? b.progress) - (a.score ?? a.progress) || a.progressAt - b.progressAt;
  }

  tick() {
    const now = Date.now();
    const dt = Math.min(0.25, (now - this.lastTick) / 1000);
    this.lastTick = now;
    if (this.phase === 'countdown' && now >= this.startAt) {
      this.phase = 'playing';
      this.broadcastRoom();
    } else if (this.phase === 'playing') {
      this.stepBots(dt);
      if (this.phase === 'playing' && (this.elapsed() >= this.rules.matchSeconds || this.elapsed() - (this.firstFinish ?? Infinity) > CHASE_SECONDS)) this.endRound();
    } else if (this.phase === 'results' && now >= this.resultsUntil) {
      this.toLobby();
    }
    if (this.phase === 'playing' || this.phase === 'countdown') {
      const karts = [];
      for (const p of this.players.values()) if (!p.spectator && p.k) karts.push([p.id, ...p.k]);
      this.broadcast({ t: 'karts', now, karts });
    }
  }

  publicState() {
    const state = super.publicState();
    state.points = this.points;
    state.firstFinish = this.firstFinish ?? null;
    for (const entry of state.players) entry.grid = this.players.get(entry.id).grid;
    return state;
  }
}

const round = (v) => Math.round(v * 100) / 100;
// Estado compacto de un kart para enviarlo por la red.
export function pack(b) {
  const flags = (b.boosting ? 1 : 0) | (b.drift ? 2 : 0) | (b.grounded ? 0 : 4);
  return [...b.p.map(round), ...b.q.map((v) => Math.round(v * 1000) / 1000), ...b.v.map(round), round(b.steer), flags];
}

// Para una persona solo se conoce su posición: se busca la muestra más cercana tras su último control.
function nearestGateHint(track, player) {
  const n = track.samples.length;
  const from = track.gates[player.progress % track.gates.length];
  let best = from;
  let bestD = Infinity;
  for (let k = 0; k < n / track.gates.length + 25; k++) {
    const i = (from + k) % n;
    const p = track.samples[i].p;
    const d = Math.hypot(p[0] - player.pos[0], p[1] - player.pos[1], p[2] - player.pos[2]);
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}
