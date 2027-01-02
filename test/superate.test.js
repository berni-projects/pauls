// Superate: un solo rival, aprende de cada partida y ataca los puntos débiles.
import assert from 'node:assert/strict';
import { analyze, emptyStats, recordMatch, sanitizeProfile } from '../shared/superate.js';
import { Room } from '../server/room.js';
import { WarRoom } from '../server/war.js';
import { PongRoom } from '../server/pong.js';
import { arenaSpawn } from '../shared/arena.js';

assert.equal(sanitizeProfile({ war: { rating: 99, time: -4, hits: 'x' } }).war.rating, 1);
assert.equal(sanitizeProfile(null).sky.games, 0);

const stats = emptyStats();
Object.assign(stats, { time: 60, edge: 30, kicks: 40 });
stats.hits.hielo = 4;
stats.downs.hielo = 4;
const learned = recordMatch({}, 'war', stats, false);
const plan = analyze(learned, 'war');
assert.equal(plan.prefer[0], 'hielo', 'usa primero lo que te tira');
assert.ok(plan.flank && plan.weak.includes('juegas cerca del borde'));
assert.ok(recordMatch(learned, 'war', stats, true).war.rating > learned.war.rating, 'si ganas, sube');

let clock = 1_000_000;
Date.now = () => clock;
const noTimers = { set: () => 0, clear() {} };
const fake = () => {
  const log = [];
  return { readyState: 1, log, send: (raw) => log.push(JSON.parse(raw)) };
};

for (const Kind of [Room, WarRoom]) {
  let profile = {};
  let attacks = 0;
  for (let game = 0; game < 3; game++) {
    const room = new Kind('BOTS', false, () => {}, {}, noTimers);
    const ws = fake();
    const me = room.add(1, ws, 'Yo', {});
    room.configure({ bots: 5 });
    room.handle(me, { t: 'profile', profile });
    room.handle(me, { t: 'config', difficulty: 'superate' });
    assert.equal(room.bots.length, 1, 'es un duelo');
    room.startCountdown();
    while (room.phase !== 'results' && room.elapsed() < 245) {
      clock += 66;
      if (room.phase === 'playing') {
        // La persona se queda quieta: en la guerra en su sitio; en el parkour, poco más allá de la salida.
        if (room.game === 'war') {
          const spot = arenaSpawn(room.course, me.slot, room.arena, room.elapsed());
          me.pos = [spot.x, 0, spot.z];
        } else {
          const p = room.course.platforms[1];
          me.pos = [p.x, p.y, p.z];
          me.progress = 1;
        }
      }
      room.tick();
    }
    assert.equal(room.phase, 'results');
    attacks += ws.log.filter((m) => m.t === 'kicked').length;
    const sent = ws.log.findLast((m) => m.t === 'profile');
    assert.ok(sent, 'devuelve lo aprendido');
    profile = sent.profile;
  }
  const mode = Kind === WarRoom ? 'war' : 'sky';
  const result = analyze(profile, mode);
  console.log(`${mode}: ${result.games} partidas, nivel ${result.level}, ${attacks} golpes a la persona; ${result.weak.join(', ')}`);
  assert.equal(result.games, 3);
  assert.ok(attacks > 0, 'el rival ataca');
  assert.ok(result.weak.includes('te quedas quieto'));
}

// Los juegos sin Superate no la aceptan.
const pong = new PongRoom('BOTS', false, () => {}, {}, noTimers);
pong.add(1, fake(), 'Yo', {});
pong.handle(pong.players.get(1), { t: 'config', difficulty: 'superate' });
assert.notEqual(pong.difficulty, 'superate');
console.log('OK superate');
