// Sala de PinPaung: dos asientos (personas o bot). La sala decide golpes, puntos y marcador.
import { DIFFICULTIES, randomLook, sanitizeLook, sanitizeName } from '../shared/constants.js';
import { PP, sideOf, ballAt, arrival, serveShot, returnShot, judge, matchWinner, servingSeat } from '../shared/pong.js';

const TICK_MS = 33;
const POINT_PAUSE = 1900;
const AUTO_SERVE = 9000;
const BOT_NAMES = ['Marcos', 'Vega', 'Bruno', 'Nadia', 'Iker', 'Lara', 'Dante', 'Irene', 'Teo', 'Mara'];

// El bot corre igual que una persona; la dificultad cambia sus reflejos y su puntería en el tiempo.
export const PONG_SKILLS = {
  facil: { reaction: 0.34, error: 0.11, smash: 0.1, aim: 0.3 },
  normal: { reaction: 0.2, error: 0.07, smash: 0.3, aim: 0.6 },
  dificil: { reaction: 0.09, error: 0.044, smash: 0.55, aim: 0.85 },
};

export class PongRoom {
  game = 'pong';

  constructor(code, isPublic, onEmpty, options = {}, timers = { set: (fn, ms) => setInterval(fn, ms), clear: (id) => clearInterval(id) }) {
    this.timers = timers;
    this.code = code;
    this.isPublic = isPublic;
    this.onEmpty = onEmpty;
    this.options = options;
    this.players = new Map();
    this.hostId = null;
    this.phase = 'lobby';
    this.difficulty = 'normal';
    this.target = 6;
    this.match = null;
    this.results = null;
    this.botId = 200000;
    this.lastTick = Date.now();
    this.timer = timers.set(() => this.tick(), TICK_MS);
  }

  get humans() {
    return [...this.players.values()].filter((p) => !p.bot);
  }

  get full() {
    return this.humans.length >= 2;
  }

  seat(n) {
    return [...this.players.values()].find((p) => p.seat === n);
  }

  add(id, ws, name, look) {
    // La persona que llega ocupa el sitio del bot.
    for (const p of this.players.values()) if (p.bot) this.players.delete(p.id);
    const player = { id, ws, name: sanitizeName(name), look: sanitizeLook(look), seat: this.seat(0) ? 1 : 0, lastEmote: 0 };
    if (this.seat(0)?.name === player.name) player.name += ' 2';
    this.players.set(id, player);
    if (this.hostId === null) this.hostId = id;
    this.send(player, { t: 'welcome', id, now: Date.now() });
    this.broadcastRoom();
    return player;
  }

  addBot() {
    if (this.players.size >= 2) return;
    const id = this.botId++;
    const used = this.humans[0]?.name;
    const names = BOT_NAMES.filter((n) => n !== used);
    this.players.set(id, {
      id,
      bot: true,
      ws: { readyState: 3, send() {} },
      name: names[Math.floor(Math.random() * names.length)],
      look: sanitizeLook(randomLook()),
      seat: this.seat(0) ? 1 : 0,
    });
  }

  remove(id) {
    const player = this.players.get(id);
    if (!player) return;
    this.players.delete(id);
    if (!this.humans.length) {
      this.timers.clear(this.timer);
      this.onEmpty(this);
      return;
    }
    this.hostId = this.humans[0].id;
    this.humans[0].seat = 0;
    this.match = null;
    this.results = null;
    this.phase = 'lobby';
    this.broadcastRoom();
  }

  configure(msg) {
    if (Object.hasOwn(DIFFICULTIES, msg.difficulty)) this.difficulty = msg.difficulty;
    if (msg.points === 6 || msg.points === 11) this.target = msg.points;
    if (msg.bots > 0) this.addBot();
    this.broadcastRoom();
  }

  handle(player, msg) {
    switch (msg.t) {
      case 'look':
        if (this.phase === 'lobby') {
          player.look = sanitizeLook(msg.look);
          this.broadcastRoom();
        }
        break;
      case 'config':
        if (player.id === this.hostId && this.phase === 'lobby') this.configure({ difficulty: msg.difficulty, points: msg.points });
        break;
      case 'start':
        if (player.id === this.hostId && this.phase === 'lobby') this.start();
        break;
      case 'lobby':
        if (player.id === this.hostId && this.phase === 'results') this.toLobby();
        break;
      case 'move':
        if (this.match && Number.isFinite(msg.x)) this.match.x[player.seat] = Math.max(-PP.limitX, Math.min(PP.limitX, msg.x));
        break;
      case 'boost':
        this.onBoost(player.seat);
        break;
      case 'serve':
        this.onServe(player.seat, msg);
        break;
      case 'swing':
        this.onSwing(player.seat, msg);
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

  start() {
    this.addBot(); // sin rival, juega el bot
    const now = Date.now();
    this.results = null;
    this.phase = 'playing';
    this.match = {
      score: [0, 0],
      first: Math.random() < 0.5 ? 0 : 1,
      server: 0,
      stage: 'serve',
      since: now + 1500, // un momento para situarse
      shot: null,
      rally: 0,
      best: 0,
      x: [0, 0],
      energy: [0.5, 0.5],
      turbo: [0, 0],
      swung: [0, 0],
      bot: {},
    };
    this.match.server = servingSeat(this.match.score, this.target, this.match.first);
    this.broadcastRoom();
    this.broadcastMatch();
  }

  toLobby() {
    this.phase = 'lobby';
    this.match = null;
    this.results = null;
    this.broadcastRoom();
  }

  onBoost(seat) {
    const m = this.match;
    const now = Date.now();
    if (!m || this.phase !== 'playing' || now < m.turbo[seat] || m.energy[seat] < PP.turboCost) return;
    m.energy[seat] -= PP.turboCost;
    m.turbo[seat] = now + PP.turboSeconds * 1000;
    this.broadcast({ t: 'turbo', seat, until: m.turbo[seat] });
  }

  onServe(seat, msg) {
    const m = this.match;
    const now = Date.now();
    if (!m || m.stage !== 'serve' || m.server !== seat || now < m.since) return;
    if (Number.isFinite(msg.x)) m.x[seat] = Math.max(-PP.limitX, Math.min(PP.limitX, msg.x));
    const held = [-1, 0, 1].includes(msg.held) ? msg.held : 0;
    m.stage = 'rally';
    m.rally = 0;
    m.shot = serveShot(seat, m.x[seat], held, now);
    this.broadcast({ t: 'shot', shot: m.shot, rally: 0 });
    this.broadcastMatch();
  }

  onSwing(seat, msg) {
    const m = this.match;
    const now = Date.now();
    if (!m || this.phase !== 'playing' || now - m.swung[seat] < PP.swingCooldown * 1000 - 60) return;
    m.swung[seat] = now;
    if (Number.isFinite(msg.x)) m.x[seat] = Math.max(-PP.limitX, Math.min(PP.limitX, msg.x));
    this.broadcast({ t: 'swing', seat });
    if (m.stage !== 'rally' || m.shot.seat === seat || m.shot.out) return;
    // El instante lo marca quien golpea, con un margen acotado para la latencia.
    const at = Number.isFinite(msg.at) ? Math.max(now - 450, Math.min(now + 100, msg.at)) : now;
    const offset = (at - arrival(m.shot)) / 1000;
    const ball = ballAt(m.shot, at);
    const result = judge(offset, ball.x - m.x[seat], m.rally);
    if (!result) return;
    const held = [-1, 0, 1].includes(msg.held) ? msg.held : 0;
    const smash = !result.out && at < m.turbo[seat];
    m.rally++;
    m.best = Math.max(m.best, m.rally);
    m.energy[seat] = Math.min(1, m.energy[seat] + (result.perfect ? 0.35 : 0.18));
    m.shot = returnShot(seat, ball, offset, held, at, { rally: m.rally, smash, perfect: result.perfect, out: result.out });
    this.broadcast({ t: 'shot', shot: m.shot, rally: m.rally, timing: result.timing });
    this.broadcastMatch();
  }

  point(seat, reason) {
    const m = this.match;
    m.score[seat]++;
    m.stage = 'point';
    m.since = Date.now() + POINT_PAUSE;
    this.broadcast({ t: 'point', seat, reason, rally: m.rally, score: m.score });
    this.broadcastMatch();
  }

  finish(winner) {
    const m = this.match;
    this.results = [winner, 1 - winner].map((seat, i) => {
      const p = this.seat(seat);
      return { id: p.id, name: p.name, look: p.look, place: i + 1, points: m.score[seat], best: m.best };
    });
    this.phase = 'results';
    this.broadcastRoom();
  }

  tick() {
    const now = Date.now();
    const dt = Math.min(0.1, (now - this.lastTick) / 1000);
    this.lastTick = now;
    const m = this.match;
    if (!m || this.phase !== 'playing') return;
    for (let seat = 0; seat < 2; seat++) if (this.seat(seat)?.bot) this.stepBot(seat, dt, now);

    if (m.stage === 'serve') {
      if (now - m.since > AUTO_SERVE) this.onServe(m.server, { held: 0 });
    } else if (m.stage === 'rally') {
      const shot = m.shot;
      const receiver = 1 - shot.seat;
      // A las personas se les da un margen por la latencia antes de cantar el punto.
      const grace = this.seat(receiver).bot ? 0 : 280;
      if (shot.out) {
        if (now > arrival(shot) + 250) this.point(receiver, 'fuera');
      } else if (now > arrival(shot) + PP.late * 1000 + grace) this.point(shot.seat, shot.serve ? 'saque' : shot.smash ? 'smash' : 'fallo');
    } else if (m.stage === 'point' && now >= m.since) {
      const winner = matchWinner(m.score, this.target);
      if (winner !== null) return this.finish(winner);
      m.server = servingSeat(m.score, this.target, m.first);
      m.stage = 'serve';
      m.since = now;
      m.shot = null;
      this.broadcastMatch();
    }
    this.broadcast({ t: 'pp', x: m.x.map((v) => Math.round(v * 100) / 100), energy: m.energy.map((v) => Math.round(v * 100) / 100) });
  }

  // El bot mueve sus teclas: va hacia la pelota, espera y golpea con su margen de error.
  stepBot(seat, dt, now) {
    const m = this.match;
    const skill = PONG_SKILLS[this.difficulty];
    let goal = 0;
    if (m.stage === 'serve' && m.server === seat) {
      if (now > m.since + 1100) this.onServe(seat, { held: Math.floor(Math.random() * 3) - 1 });
      return;
    }
    if (m.stage === 'rally' && m.shot.seat !== seat && !m.shot.out) {
      const shot = m.shot;
      if (m.bot.shot !== shot) {
        // Cuanto más larga la jugada, más le cuesta.
        const spread = skill.error * (1 + Math.min(m.rally, 12) * 0.022) * (shot.smash ? 1.5 : 1);
        m.bot = {
          shot,
          react: now + skill.reaction * 1000,
          swing: arrival(shot) + gauss() * spread * 1000,
          held: Math.random() < skill.aim ? Math.floor(Math.random() * 3) - 1 : 0,
          smash: Math.random() < skill.smash,
          done: false,
        };
      }
      const end = ballAt(shot, arrival(shot));
      goal = now >= m.bot.react ? end.x : m.x[seat];
      const left = (arrival(shot) - now) / 1000;
      const far = Math.abs(goal - m.x[seat]) - PP.reach * 0.7;
      if (now >= m.bot.react && (far > PP.speed * left || (m.bot.smash && left < 0.25))) this.onBoost(seat);
      if (!m.bot.done && now >= m.bot.swing) {
        m.bot.done = true;
        this.onSwing(seat, { at: m.bot.swing, held: m.bot.held });
      }
    }
    const speed = now < m.turbo[seat] ? PP.turbo : PP.speed;
    const step = goal - m.x[seat];
    m.x[seat] += Math.sign(step) * Math.min(Math.abs(step), speed * dt);
  }

  publicState() {
    return {
      t: 'room',
      game: 'pong',
      code: this.code,
      isPublic: this.isPublic,
      hostId: this.hostId,
      phase: this.phase,
      difficulty: this.difficulty,
      points: this.target,
      results: this.results,
      now: Date.now(),
      players: [...this.players.values()].map((p) => ({ id: p.id, name: p.name, look: p.look, bot: !!p.bot, seat: p.seat })),
    };
  }

  broadcastMatch() {
    const m = this.match;
    if (!m) return;
    this.broadcast({ t: 'match', score: m.score, server: m.server, stage: m.stage, shot: m.shot, rally: m.rally });
  }

  broadcastRoom() {
    this.broadcast(this.publicState());
  }

  send(player, data) {
    if (player.ws.readyState === 1) player.ws.send(JSON.stringify(data));
  }

  broadcast(data) {
    const raw = JSON.stringify(data);
    for (const p of this.players.values()) if (p.ws.readyState === 1) p.ws.send(raw);
  }
}

// Ruido con forma de campana para el error del bot.
function gauss() {
  return Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
}

export { sideOf };
