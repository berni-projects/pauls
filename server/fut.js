// Sala de FutPaul: 5 contra 5. La sala mueve el balón y hace de árbitro.
import { Room } from './room.js';
import { PHYS, DIFFICULTIES, sanitizeLook } from '../shared/constants.js';
import { createBody, createWorld, stepBody, launch } from '../shared/physics.js';
import { FUT, TEAMS, HALF_MINUTES, attackDir, inBox, pitchCourse, createBall, stepBall } from '../shared/fut.js';
import { FUT_SKILLS, futThink, homeSpot } from '../shared/futbot.js';

const TICK = 1 / 120;
const SIZE = FUT.team * 2;
export const SUPER_COOLDOWN = 25;
export const TACKLE_COOLDOWN = 2.5;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const round = (v) => Math.round(v * 100) / 100;
const SET_NAMES = { kickoff: 'Saque de centro', throw: 'Saque de banda', corner: 'Córner', goalkick: 'Saque de puerta', free: 'Tiro libre', penalty: '¡Penalti!' };

export class FutRoom extends Room {
  constructor(code, isPublic, onEmpty, options = {}, timers) {
    super(code, isPublic, onEmpty, { maxPlayers: SIZE, matchSeconds: 3600, ...options }, timers);
    this.game = 'fut';
    this.level = 'fut';
    this.minutes = 3;
    this.time = 0;
    this.ball = createBall();
    this.resetMatch();
  }

  makeCourse() {
    return pitchCourse();
  }

  resetMatch() {
    this.fut = { score: [0, 0], half: 1, left: (this.minutes ?? 3) * 60, stage: 'idle', set: null, holder: null, wait: 0, shots: [[], []], turn: 0 };
    this.offside = new Set();
    this.lastTouch = null;
    this.prevTouch = null;
  }

  configure(msg) {
    if (Object.hasOwn(DIFFICULTIES, msg.difficulty)) this.difficulty = msg.difficulty;
    if (HALF_MINUTES.includes(msg.points)) this.minutes = msg.points;
    this.fill();
    this.broadcastRoom();
  }

  // ---------- Equipos ----------
  count(team) {
    return [...this.players.values()].filter((p) => p.team === team).length;
  }

  // Completa con bots hasta 5 contra 5 y reparte los puestos.
  fill() {
    while (this.players.size < SIZE) this.addBot();
    for (const p of this.players.values()) {
      if (p.team === undefined) p.team = this.count(0) <= this.count(1) ? 0 : 1;
    }
    // Si un equipo se pasa de 5, un bot cambia de bando.
    for (const team of [0, 1]) {
      while (this.count(team) > FUT.team) {
        const extra = [...this.players.values()].filter((p) => p.team === team).sort((a, b) => b.bot - a.bot)[0];
        extra.team = 1 - team;
      }
    }
    this.assignRoles();
  }

  assignRoles() {
    for (const team of [0, 1]) {
      // Las personas juegan arriba; la portería es para un bot salvo que alguien la pida.
      const list = [...this.players.values()].filter((p) => p.team === team)
        .sort((a, b) => (b.wantsKeeper ?? 0) - (a.wantsKeeper ?? 0) || (b.bot ?? 0) - (a.bot ?? 0) || a.id - b.id);
      const roles = list.length && list[0].wantsKeeper ? [0, 4, 3, 1, 2] : [0, 1, 2, 3, 4];
      list.forEach((p, i) => { p.role = roles[i]; });
    }
  }

  add(id, ws, name, look) {
    const running = this.phase === 'playing' || this.phase === 'countdown';
    const bot = running && this.bots.find((b) => !b.out);
    const seat = bot && { team: bot.team, role: bot.role, pos: bot.pos, body: bot.body };
    if (bot) this.players.delete(bot.id);
    const player = super.add(id, ws, name, look);
    if (seat) {
      // Entra en el sitio de un bot sin esperar a la siguiente partida.
      Object.assign(player, { team: seat.team, role: seat.role, spectator: false, pos: seat.pos });
      this.place(player, seat.body.x, seat.body.z, 0);
    } else {
      player.team = this.count(0) <= this.count(1) ? 0 : 1;
      this.assignRoles();
    }
    this.broadcastRoom();
    return player;
  }

  remove(id) {
    const player = this.players.get(id);
    const running = this.phase === 'playing' || this.phase === 'countdown';
    if (player && running && !player.bot && this.humans.length > 1) {
      // Un bot ocupa su puesto para que sigan siendo 5.
      this.addBot();
      const bot = this.bots.at(-1);
      this.kit(bot);
      Object.assign(bot, { team: player.team, role: player.role, out: player.out, yellow: player.yellow, spectator: false });
      this.startBot(bot, player.pos?.[0] ?? 0, player.pos?.[2] ?? 0);
    }
    if (this.fut.holder === id) this.fut.holder = null;
    if (this.fut.set?.taker === id) this.fut.set.taker = null;
    super.remove(id);
  }

  kit(p) {
    p.look = sanitizeLook(p.look);
  }

  // ---------- Partida ----------
  startCountdown() {
    this.fill();
    super.startCountdown();
    this.resetMatch();
    this.time = 0;
    for (const p of this.players.values()) {
      Object.assign(p, { goals: 0, assists: 0, fouls: 0, yellow: 0, out: false, tackleUntil: 0, tackleReady: 0, superReady: 8, kickReady: 0, placedUntil: 0, v: [0, 0] });
      if (p.bot) this.startBot(p, 0, 0);
    }
    this.assignRoles();
    this.kickoff(0);
    this.broadcastRoom();
  }

  startBot(bot, x, z) {
    bot.body = createBody();
    Object.assign(bot.body, { x, z, grounded: true, ground: 0 });
    bot.world = createWorld(this.course);
    let seed = bot.id * 2654435761;
    bot.brain = { random: () => ((seed = (seed * 16807 + 11) % 2147483647) >>> 0) / 2147483647 };
    bot.pos = [x, 0, z];
    bot.yaw = 0;
  }

  place(p, x, z, yaw) {
    p.pos = [x, 0, z];
    p.yaw = yaw;
    p.v = [0, 0];
    if (p.bot) Object.assign(p.body, createBody(), { x, z, grounded: true, ground: 0 });
    else {
      p.placedUntil = this.time + 0.4;
      this.send(p, { t: 'futev', k: 'place', p: [round(x), round(z)], yaw: round(yaw) });
    }
  }

  active(team) {
    return [...this.players.values()].filter((p) => !p.out && !p.spectator && (team === undefined || p.team === team));
  }

  keeper(team) {
    const list = this.active(team);
    return list.find((p) => p.role === 0) ?? list[0];
  }

  // Todos a su campo para sacar de centro.
  lineUp(kicking) {
    for (const p of this.active()) {
      const dir = attackDir(p.team, this.fut.half);
      const spot = homeSpot(p.role, dir, { x: 0, z: 0 });
      let x = spot.x;
      let z = Math.min(spot.z * dir, -2) * dir;
      if (p.role === 0) z = -dir * (FUT.halfL - 1.5);
      else if (p.team !== kicking && Math.hypot(x, z) < FUT.circle + 1) z = -dir * (FUT.circle + 1);
      this.place(p, x, z, dir < 0 ? 0 : Math.PI);
    }
    const taker = this.pickTaker(kicking, 0, 0);
    if (taker) {
      const dir = attackDir(kicking, this.fut.half);
      this.place(taker, 0, -dir * 1.2, dir < 0 ? 0 : Math.PI);
    }
    return taker;
  }

  // Quién saca: una persona si está cerca; si no, el más cercano.
  pickTaker(team, x, z) {
    const near = (p) => Math.hypot((p.pos?.[0] ?? 0) - x, (p.pos?.[2] ?? 0) - z) - (p.bot ? 0 : 8);
    return this.active(team).filter((p) => p.role !== 0).sort((a, b) => near(a) - near(b))[0] ?? this.keeper(team);
  }

  kickoff(team) {
    this.ball = createBall(0, 0);
    this.fut.holder = null;
    this.fut.set = null;
    const taker = this.lineUp(team);
    this.setPiece('kickoff', team, 0, 0, taker);
  }

  setPiece(type, team, x, z, taker) {
    this.ball = createBall(x, z);
    this.fut.holder = null;
    this.offside.clear();
    this.lastTouch = this.prevTouch = null;
    taker ??= type === 'goalkick' ? this.keeper(team) : this.pickTaker(team, x, z);
    const dist = { kickoff: FUT.circle, throw: 3, corner: 6, goalkick: 9, free: 6, penalty: 8 }[type];
    this.fut.stage = 'set';
    this.fut.set = { type, team, x, z, dist, taker: taker?.id ?? null, age: 0 };
    this.event('whistle', { text: SET_NAMES[type], team });
  }

  event(k, data = {}) {
    this.broadcast({ t: 'futev', k, ...data });
  }

  // ---------- Órdenes de las personas ----------
  handle(player, msg) {
    switch (msg.t) {
      case 'team':
        if (this.phase !== 'lobby') break;
        // Cambiar de bando: se intercambia con un bot si el otro está lleno.
        if (this.count(1 - player.team) >= FUT.team) {
          const bot = this.bots.find((b) => b.team !== player.team);
          if (!bot) break;
          bot.team = player.team;
        }
        player.team = 1 - player.team;
        this.assignRoles();
        this.broadcastRoom();
        break;
      case 'keeper':
        if (this.phase !== 'lobby') break;
        player.wantsKeeper = player.wantsKeeper ? 0 : 1;
        this.assignRoles();
        this.broadcastRoom();
        break;
      case 'shoot':
        if (Number.isFinite(msg.yaw) && Number.isFinite(msg.power)) this.shoot(player, msg);
        break;
      case 'pass':
        if (Number.isFinite(msg.yaw)) this.pass(player, msg.yaw);
        break;
      case 'tackle':
        if (Number.isFinite(msg.yaw)) this.tackle(player, msg.yaw);
        break;
      default:
        super.handle(player, msg);
    }
  }

  onState(player, msg) {
    if (player.out || this.time < (player.placedUntil ?? 0)) return;
    const { p, v } = msg;
    if (!Array.isArray(p) || p.length !== 3 || !p.every(Number.isFinite) || !Number.isFinite(msg.yaw)) return;
    player.pos = [clamp(p[0], -FUT.halfW - 4, FUT.halfW + 4), clamp(p[1], 0, 8), clamp(p[2], -FUT.halfL - 4, FUT.halfL + 4)];
    player.yaw = msg.yaw;
    player.v = Array.isArray(v) && v.every(Number.isFinite) ? [clamp(v[0], -15, 15), clamp(v[1], -15, 15)] : [0, 0];
    player.anim = Number.isInteger(msg.a) ? msg.a & 255 : 0;
  }

  onKick() {}
  onPower() {}
  onFall() {}
  onProgress() {}

  // ---------- Balón ----------
  canPlay(p) {
    if (this.phase !== 'playing' || p.out || p.spectator || !p.pos) return false;
    const { stage, set, holder } = this.fut;
    if (holder !== null) return holder === p.id;
    if (stage === 'play') return true;
    if (stage === 'set') return set.team === p.team && (set.type !== 'penalty' || set.taker === p.id);
    if (stage === 'shootout') return set.taker === p.id && !set.shot;
    return false;
  }

  reaches(p, range = 2.2) {
    const b = this.ball;
    return Math.hypot(b.x - p.pos[0], b.z - p.pos[2]) <= range && b.y - p.pos[1] < 2.8;
  }

  shoot(p, { yaw, power, loft = 0.15, curve = 0, fire = false }) {
    if (!this.canPlay(p) || this.time < p.kickReady || !this.reaches(p, this.fut.holder === p.id ? 4 : 2.2)) return false;
    p.kickReady = this.time + 0.35;
    const b = this.ball;
    const air = b.y - p.pos[1] > 1.1 || (p.pos[1] > 0.4 && b.y > 1);
    const superShot = !!fire && this.time >= p.superReady;
    if (superShot) p.superReady = this.time + SUPER_COOLDOWN;
    let speed = 9 + clamp(power, 0, 1) * 19;
    if (superShot) speed = 36;
    if (this.fut.set?.type === 'throw') speed = 7 + clamp(power, 0, 1) * 9;
    const up = clamp(loft, -0.3, 0.9);
    const throwing = this.fut.set?.type === 'throw' || this.fut.holder === p.id;
    this.touch(p);
    if (this.fut.stage !== 'play' && this.fut.stage !== 'shootout' && this.fut.stage !== 'set') return false;
    b.vx = -Math.sin(yaw) * speed;
    b.vz = -Math.cos(yaw) * speed;
    b.vy = speed * up * 0.6 + (superShot ? 1.5 : 0);
    b.curve = clamp(curve, -8, 8);
    b.fire = superShot ? 1.6 : 0;
    if (throwing) b.y = Math.max(b.y, p.pos[1] + 1.6);
    this.event('kick', { id: p.id, power: round(speed), header: air && !throwing, fire: superShot });
    return true;
  }

  pass(p, yaw) {
    if (!p.pos) return;
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    // Al compañero más centrado en la mira.
    let best = null;
    let score = 0.55;
    for (const m of this.active(p.team)) {
      if (m === p || !m.pos) continue;
      const dx = m.pos[0] - this.ball.x, dz = m.pos[2] - this.ball.z;
      const d = Math.hypot(dx, dz);
      if (d < 2 || d > 34) continue;
      const dot = (dx * fx + dz * fz) / d;
      if (dot > score) {
        score = dot;
        best = { dx, dz, d, v: m.v ?? [0, 0] };
      }
    }
    const lead = best ? best.d / 18 : 0;
    const dx = best ? best.dx + best.v[0] * lead * 0.6 : fx * 12;
    const dz = best ? best.dz + best.v[1] * lead * 0.6 : fz * 12;
    const d = Math.hypot(dx, dz);
    this.shoot(p, { yaw: Math.atan2(-dx, -dz), power: clamp((d * 0.95 + 4 - 9) / 19, 0.05, 0.8), loft: d > 18 ? 0.3 : 0.05 });
  }

  tackle(p, yaw) {
    if (this.phase !== 'playing' || p.out || !p.pos || this.time < p.tackleReady || this.fut.holder === p.id) return;
    if (this.fut.stage !== 'play' && this.fut.stage !== 'shootout') return;
    p.tackleReady = this.time + TACKLE_COOLDOWN;
    p.tackleUntil = this.time + 0.45;
    p.tackleYaw = yaw;
    p.tackleClean = false;
    if (p.bot) launch(p.body, -Math.sin(yaw) * 12, 2.5, -Math.cos(yaw) * 12, 0.5);
    this.event('tackle', { id: p.id });
  }

  // Cada vez que alguien juega el balón: fuera de juego, saques y autoría.
  touch(p) {
    const f = this.fut;
    if (this.offside.has(p.id)) {
      this.offside.clear();
      const [x, , z] = p.pos;
      this.event('offside', { id: p.id, name: p.name });
      this.setPiece('free', 1 - p.team, clamp(x, -FUT.halfW + 1, FUT.halfW - 1), clamp(z, -FUT.halfL + 2, FUT.halfL - 2));
      return;
    }
    const from = f.stage === 'set' ? f.set.type : null;
    if (f.stage === 'set') {
      f.stage = 'play';
      f.set = null;
      this.thrown = from === 'throw' ? p.team : null;
    } else if (this.thrown !== null && this.lastTouch !== p) this.thrown = null;
    if (f.stage === 'shootout' && p.id === f.set.taker) f.set.shot = this.time;
    f.holder = null;
    if (this.lastTouch !== p) this.prevTouch = this.lastTouch;
    this.lastTouch = p;

    // Fuera de juego: compañeros que en este momento están más adelantados que el balón y la defensa.
    this.offside.clear();
    if (f.stage !== 'play' || ['throw', 'corner', 'goalkick'].includes(from)) return;
    const dir = attackDir(p.team, f.half);
    const line = this.active(1 - p.team).map((o) => (o.pos?.[2] ?? 0) * dir).sort((a, b) => b - a)[1] ?? FUT.halfL;
    for (const m of this.active(p.team)) {
      const at = (m.pos?.[2] ?? 0) * dir;
      if (m !== p && at > 0.5 && at > this.ball.z * dir + 0.8 && at > line + 0.8) this.offside.add(m.id);
    }
  }

  // Contacto del balón con los cuerpos: regate, rebotes y paradas.
  contacts() {
    const f = this.fut;
    const b = this.ball;
    if (f.stage !== 'play' && f.stage !== 'shootout') return;
    for (const p of this.active()) {
      if (!p.pos || f.holder !== null) continue;
      if (f.stage === 'shootout' && !(f.set.shot && p === this.keeper(1 - f.set.team))) continue;
      const dx = b.x - p.pos[0], dz = b.z - p.pos[2];
      const d = Math.hypot(dx, dz);
      const height = b.y - p.pos[1];
      const diving = this.time < p.tackleUntil;
      const speed = Math.hypot(b.vx, b.vy, b.vz);

      const keeping = p.role === 0 && inBox(p.pos[0], p.pos[2], -attackDir(p.team, f.half));
      if (keeping && d < (diving ? 2.6 : 1.25) && height < (diving ? 3 : 2.5) && this.time >= p.kickReady) {
        const limit = p.bot ? FUT_SKILLS[this.difficulty].catchSpeed : 22;
        const offside = this.offside.has(p.id);
        this.touch(p);
        if (offside) return;
        if (speed <= limit && !b.fire) {
          f.holder = p.id;
          f.held = 0;
          b.vx = b.vy = b.vz = b.curve = 0;
          this.event('save', { id: p.id, name: p.name, caught: true });
        } else {
          // Despeje: sale hacia fuera y hacia un lado.
          const dir = attackDir(p.team, f.half);
          b.vz = dir * speed * 0.3;
          b.vx = (Math.sign(dx) || 1) * speed * 0.35;
          b.vy = 6;
          b.fire = 0;
          p.kickReady = this.time + 0.4;
          this.event('save', { id: p.id, name: p.name, caught: false });
        }
        return;
      }

      if (diving && d < 1.6 && height < 1.3) {
        // Barrida limpia: primero el balón.
        if (!p.tackleClean) {
          p.tackleClean = true;
          this.touch(p);
          if (f.stage !== 'play') return;
          b.vx = -Math.sin(p.tackleYaw) * 13;
          b.vz = -Math.cos(p.tackleYaw) * 13;
          b.vy = 2;
          this.event('kick', { id: p.id, power: 13 });
        }
        continue;
      }

      const min = PHYS.radius + FUT.ball;
      if (d >= min || d < 1e-6 || height > PHYS.height + FUT.ball || height < -0.5) continue;
      const nx = dx / d, nz = dz / d;
      const [vx, vz] = p.bot ? [p.body.vx, p.body.vz] : (p.v ?? [0, 0]);
      const into = (b.vx - vx) * nx + (b.vz - vz) * nz;
      b.x = p.pos[0] + nx * min;
      b.z = p.pos[2] + nz * min;
      if (into >= 0) continue;
      if (this.lastTouch !== p || this.offside.has(p.id)) {
        this.touch(p);
        if (f.stage !== 'play') return;
      }
      if (-into > 9) {
        // Un tiro que da en el cuerpo rebota.
        b.vx -= 1.4 * into * nx;
        b.vz -= 1.4 * into * nz;
        b.fire = 0;
      } else {
        // Conducción: el balón va un poco por delante de quien corre.
        b.vx = vx * 1.12 + nx * 1.6;
        b.vz = vz * 1.12 + nz * 1.6;
      }
      if (height > 1.2) b.vy = Math.max(b.vy, 3);
    }
  }

  // Ayuda a conducir: a una persona que corre, el balón suelto se le queda por delante.
  dribble() {
    const p = this.lastTouch;
    const b = this.ball;
    if (this.fut.stage !== 'play' || this.fut.holder !== null || !p || p.bot || p.out || !p.pos || this.time < p.kickReady) return;
    const [vx, vz] = p.v ?? [0, 0];
    const run = Math.hypot(vx, vz);
    if (run < 1 || b.y - p.pos[1] > 0.8 || Math.hypot(b.x - p.pos[0], b.z - p.pos[2]) > 1.6 || Math.hypot(b.vx, b.vz) > 16) return;
    const k = 1 - Math.exp(-TICK * 10);
    b.vx += (vx + (p.pos[0] + (vx / run) * 0.95 - b.x) * 5 - b.vx) * k;
    b.vz += (vz + (p.pos[2] + (vz / run) * 0.95 - b.z) * 5 - b.vz) * k;
  }

  // ---------- Árbitro ----------
  fouls() {
    if (this.fut.stage !== 'play') return;
    for (const p of this.active()) {
      if (this.time >= p.tackleUntil || p.tackleClean) continue;
      const victim = this.active(1 - p.team).find((o) => o.pos && Math.hypot(o.pos[0] - p.pos[0], o.pos[2] - p.pos[2]) < 1 && Math.abs(o.pos[1] - p.pos[1]) < 1.2);
      if (!victim) continue;
      this.foul(p, victim);
      return;
    }
  }

  foul(p, victim) {
    p.tackleUntil = 0;
    p.fouls++;
    const [x, , z] = victim.pos;
    const push = [-Math.sin(p.tackleYaw) * 7, 4, -Math.cos(p.tackleYaw) * 7];
    if (victim.bot) launch(victim.body, ...push, 0.8);
    else this.send(victim, { t: 'futev', k: 'down', v: push });

    const dir = attackDir(victim.team, this.fut.half);
    const behind = victim.yaw !== undefined && Math.cos(victim.yaw - p.tackleYaw) > 0.6;
    // Último hombre: nadie más (salvo el portero) entre la víctima y la portería.
    const covered = this.active(p.team).some((o) => o !== p && o.role !== 0 && (o.pos?.[2] ?? 0) * dir > z * dir);
    let card = null;
    if (behind && !covered && z * dir > 5) card = 'roja';
    else if (behind || p.fouls >= 3) {
      p.yellow++;
      card = p.yellow >= 2 ? 'roja' : 'amarilla';
    }
    if (card === 'roja') this.expel(p);
    this.event('foul', { name: p.name, victim: victim.name, card, team: p.team });

    const box = inBox(x, z, dir);
    if (box) this.penalty(victim.team, victim);
    else this.setPiece('free', victim.team, clamp(x, -FUT.halfW + 1, FUT.halfW - 1), clamp(z, -FUT.halfL + 2, FUT.halfL - 2), victim.role === 0 ? undefined : victim);
  }

  expel(p) {
    p.out = true;
    p.pos = null;
    this.broadcastRoom();
    // Sin portero, otro ocupa la portería.
    const list = this.active(p.team);
    if (p.role === 0 && list.length) list.at(-1).role = 0;
  }

  // Penalti: balón en el punto, portero en la línea y los demás fuera del área.
  penalty(team, taker, shootout = false) {
    const dir = attackDir(team, this.fut.half);
    const spot = dir * (FUT.halfL - FUT.spot);
    const keeper = this.keeper(1 - team);
    let slot = 0;
    for (const p of this.active()) {
      if (p === taker) this.place(p, 0, spot - dir * 1.3, dir < 0 ? 0 : Math.PI);
      else if (p === keeper) this.place(p, 0, dir * (FUT.halfL - 0.4), dir < 0 ? Math.PI : 0);
      else {
        const x = (slot % 2 ? 1 : -1) * (1.5 + Math.floor(slot / 2) * 1.5);
        this.place(p, x, shootout ? (p.team === team ? 2 : -2) : dir * (FUT.halfL - FUT.boxL - 2.5), dir < 0 ? 0 : Math.PI);
        slot++;
      }
    }
    this.setPiece('penalty', team, 0, spot, taker);
  }

  goal(side) {
    const f = this.fut;
    if (f.stage === 'shootout') return this.shotDone(true);
    // Marca quien ataca hacia ese lado.
    const team = attackDir(0, f.half) === side ? 0 : 1;
    if (this.thrown !== null && this.lastTouch?.team === this.thrown) {
      // De saque de banda no vale gol directo.
      this.event('nogoal', { text: 'No vale gol de saque de banda' });
      const defending = 1 - team;
      return this.setPiece('goalkick', defending, 4, side * (FUT.halfL - 3));
    }
    f.score[team]++;
    const scorer = this.lastTouch;
    const own = scorer && scorer.team !== team;
    let assist = null;
    if (scorer && !own) {
      scorer.goals++;
      if (this.prevTouch?.team === team) {
        assist = this.prevTouch;
        assist.assists++;
      }
    }
    f.stage = 'goal';
    f.set = null;
    f.wait = 5;
    f.kicker = 1 - team;
    this.offside.clear();
    this.event('goal', { team, name: scorer?.name ?? null, id: scorer?.id ?? null, own, assist: assist?.name ?? null, score: f.score });
    this.broadcastRoom();
  }

  checkOut() {
    const b = this.ball;
    const f = this.fut;
    const R = FUT.ball;
    if (f.stage !== 'play' && f.stage !== 'shootout') return;
    const side = Math.sign(b.z) || 1;
    if (b.z * side > FUT.halfL + R && Math.abs(b.x) < FUT.goalW && b.y < FUT.goalH) return this.goal(side);
    const byLine = b.z * side > FUT.halfL + R;
    const byTouch = Math.abs(b.x) > FUT.halfW + R;
    if (!byLine && !byTouch) return;
    if (f.stage === 'shootout') return this.shotDone(false);
    const last = this.lastTouch?.team ?? 0;
    this.thrown = null;
    if (byTouch) {
      return this.setPiece('throw', 1 - last, Math.sign(b.x) * FUT.halfW, clamp(b.z, -FUT.halfL + 1, FUT.halfL - 1));
    }
    const defending = attackDir(0, f.half) === side ? 1 : 0;
    if (last === defending) this.setPiece('corner', 1 - defending, (Math.sign(b.x) || 1) * (FUT.halfW - 0.5), side * (FUT.halfL - 0.5));
    else this.setPiece('goalkick', defending, (Math.sign(b.x) || 1) * 4, side * (FUT.halfL - 3));
  }

  // ---------- Reloj, descansos y tanda ----------
  clock(dt) {
    const f = this.fut;
    if (f.stage === 'goal' || f.stage === 'break') {
      f.wait -= dt;
      if (f.wait > 0) return;
      if (f.stage === 'goal') {
        if (f.left <= 0) return this.endHalf();
        this.kickoff(f.kicker);
      } else if (f.half === 3) this.nextShot();
      else {
        f.half = 2;
        f.left = this.minutes * 60;
        this.kickoff(1);
      }
      return;
    }
    if (f.stage === 'shootout') return this.shootoutStep(dt);
    f.left -= dt;
    if (f.stage === 'set') {
      f.set.age += dt;
      // Si una persona tarda en sacar, lo hace un bot.
      const slow = this.players.get(f.set.taker);
      if (f.set.age > 6 && slow && !slow.bot) {
        const bot = this.active(f.set.team).filter((p) => p.bot && p.role !== 0)
          .sort((a, b) => Math.hypot(a.pos[0] - f.set.x, a.pos[2] - f.set.z) - Math.hypot(b.pos[0] - f.set.x, b.pos[2] - f.set.z))[0];
        if (bot) {
          f.set.taker = bot.id;
          f.set.age = 1;
          if (f.set.type === 'penalty') this.place(bot, f.set.x, f.set.z - attackDir(f.set.team, f.half) * 1.3, 0);
        }
      }
      // Quien no saca en 10 segundos pierde el privilegio: balón en juego.
      if (f.set.age > 10 && f.set.type !== 'penalty') {
        f.stage = 'play';
        f.set = null;
      } else if (f.set.age > 8 && f.set.type === 'penalty') {
        const taker = this.players.get(f.set.taker);
        if (taker?.pos) this.shoot(taker, { yaw: taker.yaw, power: 0.7, loft: 0.1 });
        else f.stage = 'play';
      }
      return;
    }
    // Descuento: no se pita con el balón en un área (como mucho 8 segundos).
    const danger = inBox(this.ball.x, this.ball.z, Math.sign(this.ball.z) || 1);
    if (f.left <= 0 && (!danger || f.left < -8)) this.endHalf();
  }

  endHalf() {
    const f = this.fut;
    f.set = null;
    f.holder = null;
    f.left = 0;
    if (f.half === 1) {
      this.event('halftime', { score: f.score });
      f.stage = 'break';
      f.wait = 6;
    } else if (f.half === 2 && f.score[0] === f.score[1]) {
      this.event('shootout', {});
      f.half = 3;
      f.stage = 'break';
      f.wait = 5;
    } else {
      this.event('fulltime', { score: f.score });
      this.endRound();
    }
  }

  nextShot() {
    const f = this.fut;
    const team = f.turn % 2;
    const list = this.active(team).sort((a, b) => b.role - a.role);
    const taker = list[Math.floor(f.turn / 2) % list.length];
    this.penalty(team, taker, true);
    this.fut.stage = 'shootout';
    this.fut.set.shot = 0;
  }

  shootoutStep(dt) {
    const f = this.fut;
    const set = f.set;
    set.age += dt;
    if (!set.shot) {
      const taker = this.players.get(set.taker);
      if (set.age > 8 && taker?.pos) this.shoot(taker, { yaw: taker.yaw, power: 0.7, loft: 0.1 });
      else if (set.age > 10) this.shotDone(false);
      return;
    }
    const stopped = Math.hypot(this.ball.vx, this.ball.vz) < 1;
    if (f.holder !== null || this.time - set.shot > 3.5 || (stopped && this.time - set.shot > 0.6)) this.shotDone(false);
  }

  shotDone(scored) {
    const f = this.fut;
    const team = f.set.team;
    f.shots[team].push(scored);
    f.turn++;
    f.holder = null;
    f.set = null;
    this.event('penaltyshot', { team, scored, shots: f.shots });
    const [a, b] = f.shots.map((s) => s.filter(Boolean).length);
    const [na, nb] = f.shots.map((s) => s.length);
    // Se acaba cuando uno ya no puede alcanzar al otro (o en la muerte súbita).
    const done = na <= 5 && nb <= 5
      ? a > b + (5 - nb) || b > a + (5 - na)
      : na === nb && a !== b;
    if (done) {
      this.event('fulltime', { score: f.score, shootout: [a, b] });
      return this.endRound();
    }
    f.stage = 'break';
    f.wait = 2.5;
  }

  // ---------- Bucle ----------
  view() {
    return {
      ball: this.ball,
      half: this.fut.half,
      players: this.active().filter((p) => p.pos).map((p) => ({ id: p.id, team: p.team, role: p.role, x: p.pos[0], z: p.pos[2] })),
      set: this.fut.set,
      holder: this.fut.holder,
      skill: FUT_SKILLS[this.difficulty],
    };
  }

  // Los rivales no pueden acercarse al balón parado.
  keepAway(p, body) {
    const { set, stage } = this.fut;
    if (stage !== 'set' || set.team === p.team) return;
    const dx = body.x - set.x, dz = body.z - set.z;
    const d = Math.hypot(dx, dz) || 0.001;
    if (d >= set.dist || (set.type === 'penalty' && p.role === 0)) return;
    body.x = set.x + (dx / d) * set.dist;
    body.z = set.z + (dz / d) * set.dist;
  }

  stepBots(dt) {
    const f = this.fut;
    const steps = Math.round(dt / TICK);
    const moving = f.stage === 'play' || f.stage === 'set' || f.stage === 'shootout';
    let view = this.view();
    for (let n = 0; n < steps && this.phase === 'playing'; n++) {
      this.time += TICK;
      if (n % 4 === 0) view = this.view();
      for (const p of this.active()) {
        if (!p.bot) continue;
        const { input, action } = futThink(p, view, TICK);
        const body = p.body;
        // En la tanda solo se mueven el lanzador y el portero.
        const frozen = !moving || (f.stage === 'shootout' && p.id !== f.set?.taker && p !== this.keeper(1 - f.set?.team));
        if (frozen) Object.assign(input, { mz: 0 });
        stepBody(body, { ...input, weight: p.look.weight }, p.world, this.time, TICK, []);
        body.x = clamp(body.x, -FUT.halfW - FUT.margin, FUT.halfW + FUT.margin);
        body.z = clamp(body.z, -FUT.halfL - FUT.margin, FUT.halfL + FUT.margin);
        this.keepAway(p, body);
        p.pos = [body.x, body.y, body.z];
        if (body.stun <= 0) p.yaw = input.yaw;
        p.anim = (Math.hypot(body.vx, body.vz) > 1 ? 1 : 0) | (body.grounded ? 0 : 2) | (body.stun > 0 ? 4 : 0);
        if (action && !frozen && body.stun <= 0) this.act(p, action);
      }
      this.separate();
      if (f.holder !== null) this.carry();
      else if (moving && f.stage !== 'set') {
        if (stepBall(this.ball, TICK) === 'post') this.event('post');
      } else if (f.stage === 'goal') stepBall(this.ball, TICK);
      this.contacts();
      this.dribble();
      this.fouls();
      this.checkOut();
      if (this.phase === 'playing') this.clock(TICK);
    }
  }

  act(p, action) {
    if (action.tackle) {
      const to = action.toward;
      this.tackle(p, Math.atan2(p.pos[0] - to.x, p.pos[2] - to.z));
      return;
    }
    const to = action.shoot;
    const error = (p.brain.random() - 0.5) * 2 * FUT_SKILLS[this.difficulty].error;
    const yaw = Math.atan2(this.ball.x - to.x, this.ball.z - to.z) + error;
    if (this.shoot(p, { yaw, power: action.power, loft: action.loft, curve: action.curve, fire: this.time >= p.superReady && p.brain.random() < 0.3 && action.power > 0.7 })) p.yaw = yaw;
  }

  // El portero lleva el balón en las manos (6 segundos como mucho).
  carry() {
    const p = this.players.get(this.fut.holder);
    if (!p?.pos) {
      this.fut.holder = null;
      return;
    }
    const b = this.ball;
    b.x = p.pos[0] - Math.sin(p.yaw) * 0.6;
    b.z = p.pos[2] - Math.cos(p.yaw) * 0.6;
    b.y = p.pos[1] + 1.1;
    this.fut.held += TICK;
    if (this.fut.held > 6) this.shoot(p, { yaw: p.yaw, power: 0.5, loft: 0.4 });
  }

  // Los jugadores no se atraviesan (cada persona se aparta en su navegador).
  separate() {
    const list = this.active().filter((p) => p.pos);
    for (const bot of list) {
      if (!bot.bot) continue;
      for (const o of list) {
        if (o === bot) continue;
        const dx = bot.body.x - o.pos[0], dz = bot.body.z - o.pos[2];
        const d = Math.hypot(dx, dz);
        if (d >= PHYS.radius * 2 || d < 0.001) continue;
        const push = (PHYS.radius * 2 - d) * 0.5;
        bot.body.x += (dx / d) * push;
        bot.body.z += (dz / d) * push;
      }
    }
  }

  tick() {
    const now = Date.now();
    const dt = Math.min(0.25, (now - this.lastTick) / 1000);
    this.lastTick = now;
    if (this.phase === 'playing') this.stepBots(dt);
    if (this.phase === 'countdown' && now >= this.startAt) {
      this.phase = 'playing';
      this.broadcastRoom();
    } else if (this.phase === 'results' && now >= this.resultsUntil) this.toLobby();
    if (this.phase === 'playing' || this.phase === 'countdown') this.broadcast(this.snapshot(now));
  }

  snapshot(now) {
    const f = this.fut;
    const b = this.ball;
    return {
      t: 'snap',
      now,
      players: this.active().filter((p) => p.pos).map((p) => [p.id, ...p.pos.map(round), round(p.yaw), p.anim]),
      ball: [round(b.x), round(b.y), round(b.z)],
      fut: {
        score: f.score,
        half: f.half,
        left: round(f.left),
        stage: f.stage,
        set: f.set && { type: f.set.type, team: f.set.team, x: f.set.x, z: f.set.z, dist: f.set.dist, taker: f.set.taker },
        holder: f.holder,
        fire: b.fire > 0,
        shots: f.half === 3 ? f.shots : null,
      },
    };
  }

  checkRoundOver() {
    if (this.phase !== 'playing' && this.phase !== 'countdown') return;
    if (!this.humans.some((p) => !p.spectator)) this.endRound();
  }

  endRound() {
    const f = this.fut;
    const total = (team) => f.score[team] * 100 + f.shots[team].filter(Boolean).length;
    const winner = total(0) === total(1) ? null : total(0) > total(1) ? 0 : 1;
    const list = [...this.players.values()].filter((p) => !p.spectator)
      .sort((a, b) => (b.team === winner) - (a.team === winner) || b.goals - a.goals || b.assists - a.assists || a.fouls - b.fouls);
    this.results = list.map((p, i) => ({
      id: p.id, name: p.name, look: p.look, place: i + 1, team: p.team, goals: p.goals, assists: p.assists,
      yellow: p.yellow, out: p.out, eliminated: false,
    }));
    this.final = { score: [...f.score], shootout: f.half === 3 ? f.shots.map((s) => s.filter(Boolean).length) : null, winner };
    f.stage = 'idle';
    this.phase = 'results';
    this.resultsUntil = Date.now() + this.rules.resultsSeconds * 1000;
    this.broadcastRoom();
  }

  publicState() {
    const state = super.publicState();
    for (const p of state.players) {
      const own = this.players.get(p.id);
      Object.assign(p, { team: own.team, role: own.role, out: !!own.out });
    }
    return { ...state, points: this.minutes, final: this.phase === 'results' ? this.final : null, teams: TEAMS.map((t) => t.name) };
  }
}

