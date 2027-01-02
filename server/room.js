// Una sala: lobby -> cuenta atrás -> partida de 4 minutos -> resultados. El servidor manda en reloj, vidas y ranking.
import { RULES, PHYS, randomLook, LEVELS, DIFFICULTIES, WEIGHT, knockback, sanitizeLook, sanitizeName } from '../shared/constants.js';
import { generateCourse, platformPose, startOffset } from '../shared/course.js';
import { createBody, createWorld, spawnOn, stepBody, launch, disarm, strikeVelocity } from '../shared/physics.js';
import { createBrain, botInput, SKILLS } from '../shared/bot.js';
import { POWERS, GUARD_SECONDS, powerTargets, powerEffect } from '../shared/powers.js';
import { SUPERATE, analyze, emptyStats, recordMatch, sanitizeProfile } from '../shared/superate.js';

const RIVAL_NAME = 'Tu Sombra';

const BOT_NAMES = ['Marcos', 'Vega', 'Bruno', 'Nadia', 'Iker', 'Lara', 'Dante', 'Irene', 'Teo', 'Mara', 'Hugo', 'Sol'];

const TICK_MS = 66;

export class Room {
  constructor(code, isPublic, onEmpty, options = {}, timers = { set: (fn, ms) => setInterval(fn, ms), clear: (id) => clearInterval(id) }) {
    this.timers = timers;
    this.code = code;
    this.isPublic = isPublic;
    this.onEmpty = onEmpty;
    this.rules = { ...RULES, ...options };
    this.players = new Map();
    this.hostId = null;
    this.phase = 'lobby';
    this.level = 'mixto';
    this.difficulty = 'normal';
    this.seed = newSeed();
    this.course = this.makeCourse();
    this.botId = 100000;
    this.lastTick = Date.now();
    this.startAt = 0;
    this.results = null;
    this.timer = timers.set(() => this.tick(), TICK_MS);
  }

  makeCourse() {
    return generateCourse(this.seed, this.level);
  }

  // En el parkour no se puede atacar a quien sigue en la salida.
  canFight(player) {
    return player.progress > 0;
  }

  // Alcance vertical de golpes y poderes: en la caída libre hace falta más margen.
  get tall() {
    return this.course.freefall ? 3 : 1;
  }

  botInput(bot, t) {
    return botInput(bot.brain, bot.body, bot.world, t, PHYS.step, bot.look.weight);
  }

  respawnBot(bot, t) {
    spawnOn(bot.body, this.course, bot.checkpoint, ((bot.slot % 5) - 2) * 0.7, t);
  }

  get humans() {
    return [...this.players.values()].filter((p) => !p.bot);
  }

  get bots() {
    return [...this.players.values()].filter((p) => p.bot);
  }

  get isSuperate() {
    return this.difficulty === SUPERATE;
  }

  get host() {
    return this.players.get(this.hostId);
  }

  // Lo aprendido del anfitrión, que es a quien estudia el rival.
  get plan() {
    return analyze(this.host?.profile, this.game ?? 'sky');
  }

  // Superate es un duelo: un único rival.
  setRival() {
    this.setBots(1);
    const [rival] = this.bots;
    if (rival) rival.name = RIVAL_NAME;
  }

  // Los bots dejan sitio: solo las personas llenan la sala.
  get full() {
    return this.humans.length >= this.rules.maxPlayers;
  }

  setBots(count) {
    const target = Math.max(0, Math.min(Math.floor(count) || 0, this.rules.maxPlayers - this.humans.length));
    while (this.bots.length > target) this.players.delete(this.bots.pop().id);
    while (this.bots.length < target) this.addBot();
  }

  addBot() {
    const pick = (list) => list[Math.floor(Math.random() * list.length)];
    const look = randomLook();
    const id = this.botId++;
    this.players.set(id, {
      id,
      bot: true,
      ws: { readyState: 3, send() {} },
      name: this.uniqueName(pick(BOT_NAMES.filter((n) => !this.bots.some((b) => b.name === n)))),
      look: sanitizeLook(look),
      ...freshRound(),
      spectator: this.phase === 'playing' || this.phase === 'countdown',
    });
  }

  add(id, ws, name, look) {
    const player = {
      id,
      ws,
      name: this.uniqueName(sanitizeName(name)),
      look: sanitizeLook(look),
      ...freshRound(),
      // Quien entra con la partida en marcha mira hasta la siguiente.
      spectator: this.phase === 'playing' || this.phase === 'countdown',
    };
    if (this.players.size >= this.rules.maxPlayers && this.bots.length) this.players.delete(this.bots.pop().id);
    this.players.set(id, player);
    if (this.hostId === null) this.hostId = id;
    this.send(player, { t: 'welcome', id, now: Date.now() });
    this.broadcastRoom();
    this.feed(`${player.name} se unió`, 'join');
    return player;
  }

  uniqueName(name) {
    const used = new Set([...this.players.values()].map((p) => p.name));
    if (!used.has(name)) return name;
    let n = 2;
    while (used.has(`${name} ${n}`)) n++;
    return `${name} ${n}`;
  }

  remove(id) {
    const player = this.players.get(id);
    if (!player) return;
    this.players.delete(id);
    if (this.humans.length === 0) {
      this.timers.clear(this.timer);
      this.onEmpty(this);
      return;
    }
    if (this.hostId === id) this.hostId = this.humans[0].id;
    this.feed(`${player.name} salió`, 'leave');
    this.broadcastRoom();
    this.checkRoundOver();
  }

  handle(player, msg) {
    switch (msg.t) {
      case 'look':
        if (this.phase === 'lobby') {
          player.look = sanitizeLook(msg.look);
          this.broadcastRoom();
        }
        break;
      case 'profile':
        if (this.phase === 'lobby') {
          player.profile = sanitizeProfile(msg.profile);
          this.broadcastRoom();
        }
        break;
      case 'config':
        if (player.id === this.hostId && this.phase === 'lobby') this.configure(msg);
        break;
      case 'kick':
        this.onKick(player);
        break;
      case 'power':
        this.onPower(player, msg.k);
        break;
      case 'start':
        if (player.id === this.hostId && this.phase === 'lobby') this.startCountdown();
        break;
      case 'lobby':
        if (player.id === this.hostId && this.phase === 'results') this.toLobby();
        break;
      case 'state':
        this.onState(player, msg);
        break;
      case 'progress':
        this.onProgress(player, msg);
        break;
      case 'fall':
        this.onFall(player);
        break;
      case 'emote':
        if ([1, 2, 3].includes(msg.e) && Date.now() - player.lastEmote > 700) {
          player.lastEmote = Date.now();
          this.broadcast({ t: 'emote', id: player.id, e: msg.e });
        }
        break;
      case 'ping':
        this.send(player, { t: 'pong', c: msg.c, s: Date.now() });
        break;
    }
  }

  configure(msg) {
    if (Object.hasOwn(LEVELS, msg.level)) this.level = msg.level;
    if (Object.hasOwn(DIFFICULTIES, msg.difficulty) || msg.difficulty === SUPERATE) this.difficulty = msg.difficulty;
    if (this.isSuperate) this.setRival();
    else if (Number.isFinite(msg.bots)) this.setBots(msg.bots);
    this.broadcastRoom();
  }

  onKick(player) {
    if (this.phase !== 'playing' || !this.isRacing(player) || !player.pos) return;
    const now = Date.now();
    // Sin espera: cada clic es una patada.
    player.lastKick = now;
    if (player.stats) player.stats.kicks++;
    this.broadcast({ t: 'kick', id: player.id });
    // En la salida no se puede patear a nadie.
    if (!this.canFight(player)) return;
    const fx = -Math.sin(player.yaw);
    const fz = -Math.cos(player.yaw);
    for (const other of this.players.values()) {
      if (other === player || !this.isRacing(other) || !other.pos || !this.canFight(other) || now < other.safeUntil) continue;
      const dx = other.pos[0] - player.pos[0];
      const dz = other.pos[2] - player.pos[2];
      const dist = Math.hypot(dx, dz);
      if (dist > PHYS.kickRange + (this.tall - 1) * 0.4 || Math.abs(other.pos[1] - player.pos[1]) > 1.5 * this.tall) continue;
      if (dist > 0.6 && (dx * fx + dz * fz) / dist < 0.45) continue;
      const force = knockback(player.look.weight, other.look.weight);
      const velocity = [fx * force, 5.5, fz * force];
      this.strike(player, other, { v: velocity, stun: 0.45, freeze: 0 }, 'una patada');
      this.broadcast({ t: 'thud', id: other.id });
    }
  }

  // Golpe recibido: los bots lo aplican aquí; cada persona, en su navegador.
  strike(from, to, effect, past, kind = 'patada') {
    to.kickedBy = from.name;
    to.kickedWith = past;
    to.kickedAt = Date.now();
    to.kickedKind = kind;
    if (to.stats) to.stats.hits[kind]++;
    if (!to.bot) {
      this.send(to, { t: 'kicked', from: from.id, k: kind, ...effect });
      return;
    }
    if (effect.v) launch(to.body, ...strikeVelocity(this.course, to.body, effect.v), effect.stun);
    if (effect.noJump) disarm(to.body);
    if (effect.freeze) to.body.frozen = effect.freeze;
  }

  onPower(player, kind) {
    if (!Object.hasOwn(POWERS, kind) || this.phase !== 'playing' || !this.isRacing(player) || !player.pos) return;
    const now = Date.now();
    if (now - (player.powers[kind] ?? 0) < POWERS[kind].cooldown * 1000 - 100) return;
    const open = [...this.players.values()].filter((o) => o !== player && this.isRacing(o) && o.pos
      && this.canFight(o) && now >= o.safeUntil && now >= o.guardUntil);
    const targets = this.canFight(player) ? powerTargets(kind, player.pos, player.yaw, open, this.tall) : [];
    // Sin nadie a tiro no se gasta (la onda sí, salvo en la salida).
    if (!this.canFight(player) || (!targets.length && kind !== 'onda')) {
      this.send(player, { t: 'miss', k: kind, start: !this.canFight(player) });
      return;
    }
    player.powers[kind] = now;
    if (player.stats) player.stats.powers++;
    for (const other of targets) {
      other.guardUntil = now + GUARD_SECONDS * 1000;
      this.strike(player, other, powerEffect(kind, player.pos, player.look.weight, other.pos, other.look.weight), POWERS[kind].past, kind);
    }
    this.broadcast({ t: 'power', k: kind, id: player.id, from: player.pos.map(round), hits: targets.map((o) => o.id) });
  }

  onState(player, msg) {
    if (!this.isRacing(player)) return;
    const { p, yaw, a } = msg;
    if (!Array.isArray(p) || p.length !== 3 || !p.every(Number.isFinite) || !Number.isFinite(yaw)) return;
    player.pos = p;
    player.yaw = yaw;
    player.anim = Number.isInteger(a) ? a & 255 : 0;
    // Los recién reaparecidos tienen un instante de protección.
  }

  onProgress(player, msg) {
    if (this.phase !== 'playing' || !this.isRacing(player)) return;
    const i = msg.i;
    const { p } = msg;
    if (!Number.isInteger(i) || i <= player.progress || i > this.course.finishIndex || i - player.progress > 3) return;
    if (!Array.isArray(p) || p.length !== 3 || !p.every(Number.isFinite)) return;
    // La posición declarada debe estar realmente sobre esa plataforma.
    const platform = this.course.platforms[i];
    const pose = platformPose(platform, this.elapsed());
    const slack = Math.hypot(platform.w, platform.l) / 2 + 5;
    if (Math.hypot(p[0] - pose.x, p[2] - pose.z) > slack || Math.abs(p[1] - pose.y) > 6) return;

    player.progress = i;
    player.progressAt = this.elapsed();
    if (this.course.checkpoints.includes(i)) {
      player.checkpoint = i;
      this.feed(`${player.name} llegó al control ${this.course.checkpoints.indexOf(i)}`, 'checkpoint');
    }
    if (i === this.course.finishIndex) {
      player.finishedAt = this.elapsed();
      this.feed(`¡${player.name} llegó a la meta!`, 'finish');
      this.broadcast({ t: 'finished', id: player.id, time: player.finishedAt });
    }
    this.broadcastRoom();
    this.checkRoundOver();
  }

  onFall(player) {
    if (this.phase !== 'playing' || !this.isRacing(player)) return;
    const now = Date.now();
    if (now - player.lastFall < 900) return;
    player.lastFall = now;
    player.falls++;
    player.safeUntil = now + 1800;
    const by = player.kickedBy && now - player.kickedAt < 4500 ? player.kickedBy : null;
    player.kickedBy = null;
    if (player.stats) {
      player.stats.falls++;
      if (by) player.stats.downs[player.kickedKind]++;
      // En el parkour se apunta contra qué tipo de plataforma falló.
      const next = this.course.platforms[Math.min(player.progress + 1, this.course.finishIndex)];
      if (!by && next && Object.hasOwn(player.stats.types, next.type)) player.stats.types[next.type]++;
    }
    if (by) this.feed(`${by} tiró a ${player.name} con ${player.kickedWith}`, 'out');
    if (player.falls >= this.rules.maxFalls) {
      player.eliminatedAt = this.elapsed();
      this.feed(`${player.name} quedó eliminado`, 'out');
      this.broadcast({ t: 'eliminated', id: player.id });
    } else {
      this.feed(`${player.name} se cayó (${player.falls}/${this.rules.maxFalls})`, 'fall');
    }
    this.send(player, { t: 'falls', falls: player.falls, checkpoint: player.checkpoint });
    this.broadcastRoom();
    this.checkRoundOver();
  }

  isRacing(player) {
    return !player.spectator && player.eliminatedAt === null && player.finishedAt === null;
  }

  elapsed() {
    return (Date.now() - this.startAt) / 1000;
  }

  startCountdown() {
    if (this.isSuperate) this.setRival();
    this.seed = newSeed();
    this.course = this.makeCourse();
    this.results = null;
    let slot = 0;
    for (const p of this.players.values()) {
      Object.assign(p, freshRound(), { spectator: false, slot: slot++ });
      if (!p.bot) p.stats = emptyStats();
      if (p.bot) this.spawnBot(p);
    }
    this.phase = 'countdown';
    this.startAt = Date.now() + this.rules.countdownSeconds * 1000;
    this.broadcastRoom();
  }

  spawnBot(p) {
    const { side, back } = startOffset(p.slot);
    p.body = createBody();
    spawnOn(p.body, this.course, 0, side);
    p.body.z += back;
    const plan = this.isSuperate ? this.plan : null;
    p.brain = createBrain(plan ? plan.skill : SKILLS[this.difficulty]);
    p.brain.plan_ = plan;
    p.brain.powerWait = plan ? 4 : 8 + Math.random() * this.bots.length * 3;
    p.world = createWorld(this.course); // sus plataformas frágiles, como cada persona
    p.pos = [p.body.x, p.body.y, p.body.z];
  }

  checkRoundOver() {
    if (this.phase !== 'playing' && this.phase !== 'countdown') return;
    // Cuando no queda ninguna persona corriendo no se espera a los bots.
    const contenders = this.humans.filter((p) => !p.spectator);
    if (contenders.every((p) => !this.isRacing(p))) this.endRound();
  }

  endRound() {
    const contenders = [...this.players.values()].filter((p) => !p.spectator);
    contenders.sort((a, b) => this.ranking(a, b));
    this.results = contenders.map((p, index) => ({
      id: p.id,
      name: p.name,
      look: p.look,
      place: index + 1,
      progress: Math.max(0, p.progress) / this.course.finishIndex,
      time: p.finishedAt,
      falls: p.falls,
      kos: p.kos ?? 0,
      eliminated: p.eliminatedAt !== null,
    }));
    this.learn(contenders);
    this.phase = 'results';
    this.resultsUntil = Date.now() + this.rules.resultsSeconds * 1000;
    this.broadcastRoom();
  }

  // Cada persona se lleva lo aprendido de su partida; su navegador lo guarda.
  learn(ranked) {
    const rival = this.isSuperate ? ranked.findIndex((p) => p.bot) : -1;
    for (const [place, player] of ranked.entries()) {
      if (player.bot || !player.stats || player.stats.time < 5) continue;
      player.profile = recordMatch(player.profile, this.game ?? 'sky', player.stats, rival < 0 ? null : place < rival);
      player.stats = null;
      this.send(player, { t: 'profile', profile: player.profile });
    }
  }

  // Dos veces por segundo se anota cómo se mueve cada persona.
  watch(dt) {
    for (const p of this.players.values()) {
      const s = p.stats;
      // Caer al vacío en la guerra no cuenta como saltar ni como ir por el borde.
      if (p.bot || !s || !p.pos || !this.isRacing(p) || (this.game === 'war' && p.pos[1] < -0.5)) continue;
      s.time += dt;
      if ((p.anim & 6) === 2) s.air += dt; // en el aire sin que lo hayan lanzado
      if (this.nearEdge(p)) s.edge += dt;
      s.since = (s.since ?? 0) + dt;
      if (s.since < 0.5) continue;
      if (s.last && Math.hypot(p.pos[0] - s.last[0], p.pos[2] - s.last[2]) < 0.4) s.idle += s.since;
      s.last = p.pos;
      s.since = 0;
    }
  }

  nearEdge() {
    return false;
  }

  // ¿Es buen momento para atacar a esta persona?
  exposed(p) {
    const next = this.course.platforms[Math.min(p.progress + 1, this.course.finishIndex)];
    return !!(p.anim & 2) || next?.type === this.plan.weakType || this.nearEdge(p) || (p.stats?.since ?? 0) > 0.4;
  }

  // El rival guarda el poder unos segundos hasta pillarte en un mal momento.
  rivalPower(bot, plan) {
    const { brain, body } = bot;
    const prey = this.host;
    const now = Date.now();
    if (!prey?.pos || !this.isRacing(prey) || !this.canFight(prey) || now < prey.safeUntil || now < prey.guardUntil) return;
    if (!this.exposed(prey) && brain.powerWait > -6) return;
    const aim = Math.atan2(body.x - prey.pos[0], body.z - prey.pos[2]);
    const kind = plan.prefer.find((k) => now - (bot.powers[k] ?? 0) >= POWERS[k].cooldown * 1000 && powerTargets(k, bot.pos, aim, [prey], this.tall).length);
    if (!kind) return;
    bot.yaw = aim;
    brain.powerWait = brain.skill.powerDelay * (0.6 + Math.random() * 0.8);
    this.onPower(bot, kind);
  }

  ranking(a, b) {
    return compare(a, b);
  }

  toLobby() {
    this.phase = 'lobby';
    this.results = null;
    for (const p of this.players.values()) Object.assign(p, freshRound(), { spectator: false });
    this.broadcastRoom();
  }

  stepBots(dt) {
    const end = this.elapsed();
    const steps = Math.round(dt / PHYS.step);
    const racers = [...this.players.values()].filter((p) => this.isRacing(p) && p.pos);
    for (const bot of racers) {
      if (!bot.bot || !this.isRacing(bot)) continue;
      const { body, brain } = bot;
      for (let n = steps - 1; n >= 0 && this.isRacing(bot); n--) {
        const t = end - n * PHYS.step;
        const events = [];
        stepBody(body, this.botInput(bot, t), bot.world, t, PHYS.step, events);
        for (const e of events) {
          if (e.type === 'platform' && e.index > bot.progress) this.onProgress(bot, { i: e.index, p: [body.x, body.y, body.z] });
          if (e.type === 'fall') {
            bot.lastFall = 0;
            this.onFall(bot);
            this.respawnBot(bot, t);
            brain.from = -1;
            break;
          }
        }
      }
      // Empujones entre Pauls.
      for (const other of racers) {
        if (other === bot) continue;
        const dx = body.x - other.pos[0];
        const dz = body.z - other.pos[2];
        const dist = Math.hypot(dx, dz);
        if (dist >= PHYS.radius * 2 || Math.abs(body.y - other.pos[1]) > 1.6 || dist < 0.001) continue;
        const share = (other.look.weight / (other.look.weight + bot.look.weight)) * (PHYS.radius * 2 - dist) * 0.5;
        body.x += (dx / dist) * share;
        body.z += (dz / dist) * share;
      }
      bot.pos = [body.x, body.y, body.z];
      bot.yaw = botYaw(body, bot.yaw);
      bot.anim = (Math.hypot(body.vx, body.vz) > 1 ? 1 : 0) | (body.grounded ? 0 : 2) | (body.stun > 0 ? 4 : 0) | (body.frozen > 0 ? 8 : 0);
      this.botKick(bot, racers, dt);
      this.botPower(bot, racers, dt);
    }
  }

  // Como una persona: se gira hacia quien tiene a tiro y le da la patada.
  botKick(bot, racers, dt) {
    const { body, brain } = bot;
    const now = Date.now();
    const target = (body.grounded || this.course.freefall) && this.canFight(bot) && racers.find((o) => o !== bot && this.isRacing(o) && this.canFight(o) && now >= o.safeUntil
      && Math.abs(o.pos[1] - body.y) < 1.2 * this.tall && Math.hypot(o.pos[0] - body.x, o.pos[2] - body.z) < PHYS.kickRange - 0.2);
    brain.aim = target ? brain.aim + dt : 0;
    if (!target || brain.aim < brain.skill.kickDelay || now - bot.lastKick < PHYS.botKickGap * 1000) return;
    bot.yaw = Math.atan2(body.x - target.pos[0], body.z - target.pos[2]);
    brain.aim = 0;
    this.onKick(bot);
  }

  // Los bots usan los mismos poderes, con un respiro entre uno y otro según la dificultad.
  botPower(bot, racers, dt) {
    const { body, brain } = bot;
    brain.powerWait -= dt;
    if (brain.powerWait > 0 || (!body.grounded && !this.course.freefall) || body.frozen > 0 || !this.canFight(bot) || !this.isRacing(bot)) return;
    if (brain.plan_) return this.rivalPower(bot, brain.plan_);
    const now = Date.now();
    const ready = (k) => now - (bot.powers[k] ?? 0) >= POWERS[k].cooldown * 1000;
    const open = racers.filter((o) => o !== bot && this.isRacing(o) && this.canFight(o) && now >= o.safeUntil && now >= o.guardUntil);
    let kind = ready('onda') && powerTargets('onda', bot.pos, 0, open, this.tall).length ? 'onda' : null;
    let yaw = bot.yaw;
    if (!kind) {
      // Frena o trae hacia atrás a quien va por delante.
      for (const rival of open.filter((o) => o.progress >= bot.progress)) {
        const aim = Math.atan2(body.x - rival.pos[0], body.z - rival.pos[2]);
        const far = Math.hypot(rival.pos[0] - body.x, rival.pos[2] - body.z) > 4;
        kind = ['gancho', 'hielo'].find((k) => ready(k) && (far || k === 'hielo') && powerTargets(k, bot.pos, aim, [rival], this.tall).length) ?? null;
        if (kind) {
          yaw = aim;
          break;
        }
      }
    }
    if (!kind) return;
    bot.yaw = yaw;
    brain.powerWait = brain.skill.powerDelay * (0.6 + Math.random() * 0.8);
    this.onPower(bot, kind);
  }

  tick() {
    const now = Date.now();
    const dt = Math.min(0.25, (now - this.lastTick) / 1000);
    this.lastTick = now;
    if (this.phase === 'playing') {
      this.watch(dt);
      this.stepBots(dt);
    }
    if (this.phase === 'countdown' && now >= this.startAt) {
      this.phase = 'playing';
      this.broadcastRoom();
    } else if (this.phase === 'playing' && this.elapsed() >= this.rules.matchSeconds) {
      this.endRound();
    } else if (this.phase === 'results' && now >= this.resultsUntil) {
      this.toLobby();
    }
    if (this.phase === 'playing' || this.phase === 'countdown') {
      const list = [];
      for (const p of this.players.values()) {
        if (p.pos && this.isRacing(p)) list.push([p.id, ...p.pos.map(round), round(p.yaw), p.anim]);
      }
      this.broadcast({ t: 'snap', now, players: list });
    }
  }

  publicState() {
    return {
      t: 'room',
      game: this.game ?? 'sky',
      arena: this.arena,
      code: this.code,
      isPublic: this.isPublic,
      hostId: this.hostId,
      phase: this.phase,
      seed: this.seed,
      level: this.level,
      difficulty: this.difficulty,
      superate: this.isSuperate ? (({ level, games, wins, weak }) => ({ level, games, wins, weak }))(this.plan) : null,
      startAt: this.startAt,
      matchSeconds: this.rules.matchSeconds,
      maxFalls: this.rules.maxFalls,
      results: this.results,
      now: Date.now(),
      players: [...this.players.values()].map((p) => ({
        id: p.id,
        name: p.name,
        look: p.look,
        bot: !!p.bot,
        slot: p.slot,
        falls: p.falls,
        kos: p.kos ?? 0,
        progress: p.progress,
        checkpoint: p.checkpoint,
        finishedAt: p.finishedAt,
        eliminated: p.eliminatedAt !== null,
        spectator: p.spectator,
      })),
    };
  }

  // Los bots pesan lo mismo que el anfitrión: corren y saltan exactamente igual.
  matchBotWeights() {
    const weight = this.players.get(this.hostId)?.look.weight;
    if (!weight) return;
    for (const bot of this.bots) {
      if (bot.look.weight !== weight) bot.look = { ...bot.look, weight };
    }
  }

  broadcastRoom() {
    this.matchBotWeights();
    this.broadcast(this.publicState());
  }

  feed(text, kind) {
    this.broadcast({ t: 'feed', text, kind });
  }

  send(player, data) {
    if (player.ws.readyState === 1) player.ws.send(JSON.stringify(data));
  }

  broadcast(data) {
    const raw = JSON.stringify(data);
    for (const p of this.players.values()) {
      if (p.ws.readyState === 1) p.ws.send(raw);
    }
  }
}

function freshRound() {
  return {
    slot: 0,
    falls: 0,
    lastFall: 0,
    lastEmote: 0,
    lastKick: 0,
    safeUntil: 0,
    guardUntil: 0,
    powers: {},
    kickedWith: '',
    kickedBy: null,
    kickedAt: 0,
    progress: 0,
    progressAt: 0,
    checkpoint: 0,
    finishedAt: null,
    eliminatedAt: null,
    pos: null,
    yaw: 0,
    anim: 0,
  };
}

// Primero quienes llegaron (por tiempo), luego supervivientes (por avance) y al final eliminados.
function compare(a, b) {
  const group = (p) => (p.finishedAt !== null ? 0 : p.eliminatedAt === null ? 1 : 2);
  if (group(a) !== group(b)) return group(a) - group(b);
  if (group(a) === 0) return a.finishedAt - b.finishedAt;
  if (a.progress !== b.progress) return b.progress - a.progress;
  return a.falls - b.falls || a.progressAt - b.progressAt;
}

function newSeed() {
  return Math.floor(Math.random() * 2 ** 31);
}

function botYaw(body, previous) {
  return Math.hypot(body.vx, body.vz) > 1 && body.stun <= 0 ? Math.atan2(-body.vx, -body.vz) : previous;
}

function round(v) {
  return Math.round(v * 100) / 100;
}
