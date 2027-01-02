// Sala de guerra: todos contra todos. Quien tira a los demás de la arena y sigue en pie, gana.
import { Room } from './room.js';
import { createBody } from '../shared/physics.js';
import { generateArena, setArena, arenaSpawn } from '../shared/arena.js';
import { warInput } from '../shared/warbot.js';
import { DIFFICULTIES } from '../shared/constants.js';
import { SUPERATE } from '../shared/superate.js';

const GRACE = 3; // segundos sin golpes al empezar

export class WarRoom extends Room {
  constructor(code, isPublic, onEmpty, options = {}, timers) {
    super(code, isPublic, onEmpty, { maxFalls: 3, matchSeconds: 180, ...options }, timers);
    this.game = 'war';
    this.level = 'guerra';
    this.arena = 2;
    this.course = this.makeCourse();
  }

  makeCourse() {
    return generateArena(this.seed, this.arena ?? 2);
  }

  configure(msg) {
    if (Object.hasOwn(DIFFICULTIES, msg.difficulty) || msg.difficulty === SUPERATE) this.difficulty = msg.difficulty;
    if (this.isSuperate) this.setRival();
    else if (Number.isFinite(msg.bots)) this.setBots(msg.bots);
    this.broadcastRoom();
  }

  canFight() {
    return this.phase === 'playing' && this.elapsed() > GRACE;
  }

  nearEdge(p) {
    const half = this.course.platforms[0].w / 2;
    return Math.max(Math.abs(p.pos[0]), Math.abs(p.pos[2])) > half * 0.65;
  }

  startCountdown() {
    if (this.isSuperate) this.setRival();
    if (this.players.size < 2) this.setBots(1); // sin rival no hay guerra
    this.arena = this.players.size;
    super.startCountdown();
    for (const p of this.players.values()) {
      p.kos = 0;
      if (p.bot) this.place(p, 0);
    }
  }

  place(bot, t) {
    const spot = arenaSpawn(this.course, bot.slot, this.arena, t);
    Object.assign(bot.body, createBody(), { x: spot.x, z: spot.z, grounded: true, ground: 0 });
    bot.pos = [spot.x, 0, spot.z];
    bot.yaw = spot.yaw;
  }

  respawnBot(bot, t) {
    this.place(bot, t);
  }

  botInput(bot, t) {
    const rivals = [...this.players.values()].filter((o) => o !== bot && this.isRacing(o) && o.pos).map((o) => ({ x: o.pos[0], y: o.pos[1], z: o.pos[2], yaw: o.yaw }));
    return warInput(bot.brain, bot.body, bot.world, rivals, 1 / 120, bot.look.weight);
  }

  stepBots(dt) {
    setArena(this.course, this.elapsed());
    super.stepBots(dt);
  }

  // Los golpes empujan más y dejan sin doble salto: quien sale de la arena, cae.
  strike(from, to, effect, past, kind) {
    const v = effect.v && [effect.v[0] * 1.25, effect.v[1], effect.v[2] * 1.25];
    super.strike(from, to, v ? { ...effect, v, noJump: true } : effect, past, kind);
  }

  onFall(player) {
    const falls = player.falls;
    const by = player.kickedBy && Date.now() - player.kickedAt < 4500 ? player.kickedBy : null;
    const attacker = by && [...this.players.values()].find((p) => p.name === by);
    super.onFall(player);
    if (attacker && player.falls > falls) attacker.kos++;
  }

  // Termina cuando queda uno en pie o no queda ninguna persona peleando.
  checkRoundOver() {
    if (this.phase !== 'playing' && this.phase !== 'countdown') return;
    const alive = [...this.players.values()].filter((p) => this.isRacing(p));
    if (alive.length <= 1 || !alive.some((p) => !p.bot)) this.endRound();
  }

  ranking(a, b) {
    const out = (p) => (p.eliminatedAt === null ? Infinity : p.eliminatedAt);
    if (out(a) !== out(b)) return out(b) - out(a);
    return a.falls - b.falls || b.kos - a.kos;
  }
}
