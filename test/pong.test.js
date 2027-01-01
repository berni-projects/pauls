// PinPaung: trayectorias, juicio del golpe y partidas completas en la sala sin red ni esperas.
import assert from 'node:assert/strict';
import { PP, ballAt, arrival, serveShot, returnShot, judge, matchWinner, servingSeat } from '../shared/pong.js';
import { PongRoom } from '../server/pong.js';

assert.equal(judge(0, 0).perfect, true);
assert.equal(judge(-0.3, 0), null, 'demasiado pronto: al aire');
assert.equal(judge(0, 1.2), null, 'fuera de alcance');
assert.equal(judge(-0.21, 0).out, true);
assert.equal(matchWinner([6, 5], 6), null);
assert.equal(matchWinner([7, 5], 6), 0);
assert.equal(servingSeat([1, 1], 6), 1);
assert.equal(servingSeat([5, 6], 6), 1);

// La pelota pasa por encima de la red y bota dentro de la mesa rival en cualquier golpe válido.
for (const seat of [0, 1]) {
  for (const smash of [false, true]) {
    for (let offset = PP.outEarly; offset <= PP.outLate; offset += 0.02) {
      for (const held of [-1, 0, 1]) {
        const from = { x: 0.9 * held, y: 1.08, z: seat ? -PP.hitZ : PP.hitZ };
        const shot = returnShot(seat, from, offset, held, 0, { smash });
        const hit = shot.points[1];
        assert.ok(Math.abs(hit.x) < PP.halfW && Math.abs(hit.z) < PP.halfL && Math.sign(hit.z) === (seat ? 1 : -1), 'bota en el campo rival');
        for (let t = 0; t < arrival(shot); t += 5) {
          const p = ballAt(shot, t);
          if (Math.abs(p.z) < 0.05) assert.ok(p.y > PP.top + 0.1, 'pasa la red');
        }
      }
    }
  }
}
const serve = serveShot(0, 0, 1, 0);
assert.ok(serve.points[2].z > 0 && serve.points[3].z < 0, 'el saque bota en los dos campos');

let clock = 1_000_000;
Date.now = () => clock;
const noTimers = { set: () => 0, clear() {} };
const fake = () => {
  const log = [];
  return { readyState: 1, log, send: (raw) => log.push(JSON.parse(raw)) };
};

// Dos personas: el saque, una devolución a tiempo y un punto por no golpear.
const room = new PongRoom('TEST', false, () => {}, {}, noTimers);
const a = room.add(1, fake(), 'A', {});
const b = room.add(2, fake(), 'A', {});
assert.equal(room.full, true);
assert.equal(b.name, 'A 2');
room.handle(a, { t: 'start' });
const run = (ms) => { for (let t = 0; t < ms; t += 33) { clock += 33; room.tick(); } };
run(2000);
const server = room.match.server;
const [hitter, other] = server === 0 ? [a, b] : [b, a];
room.handle(other, { t: 'serve' });
assert.equal(room.match.stage, 'serve', 'solo saca quien tiene el saque');
room.handle(hitter, { t: 'serve', x: 0, held: 0 });
const first = room.match.shot;
run(arrival(first) - clock);
room.handle(other, { t: 'swing', at: clock, x: ballAt(first, clock).x, held: 0 });
assert.equal(room.match.shot.seat, other.seat, 'devuelta');
run(3000);
assert.equal(room.match.score[other.seat], 1, 'punto si no se golpea');

// Contra el bot, con una "persona" que juega bien: los partidos terminan y hay peloteo.
for (const difficulty of ['facil', 'normal', 'dificil']) {
  let wins = 0;
  let rallies = 0;
  let smashes = 0;
  const games = 60;
  for (let game = 0; game < games; game++) {
    const match = new PongRoom('BOTS', false, () => {}, {}, noTimers);
    const me = match.add(1, fake(), 'Yo', {});
    match.configure({ bots: 1, difficulty });
    match.handle(me, { t: 'start' });
    let planned = null;
    let swingAt = 0;
    for (let n = 0; n < 20000 && match.phase === 'playing'; n++) {
      clock += 33;
      const m = match.match;
      if (m.stage === 'serve' && m.server === 0 && clock > m.since + 500) match.handle(me, { t: 'serve', x: m.x[0], held: 0 });
      if (m.stage === 'rally' && m.shot.seat === 1 && !m.shot.out) {
        if (planned !== m.shot) {
          planned = m.shot;
          swingAt = arrival(m.shot) + Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(6.283 * Math.random()) * 70;
        }
        const goal = ballAt(m.shot, arrival(m.shot)).x;
        m.x[0] += Math.max(-0.1, Math.min(0.1, goal - m.x[0]));
        if (clock >= swingAt) {
          match.handle(me, { t: 'swing', at: swingAt, held: 0 });
          swingAt = Infinity;
        }
      }
      match.tick();
    }
    assert.equal(match.phase, 'results', 'el partido termina');
    if (match.results[0].id === 1) wins++;
    rallies += match.results[0].best;
    smashes += me.ws.log.filter((x) => x.t === 'shot' && x.shot.smash).length;
  }
  console.log(`${difficulty}: gana la persona ${wins}/${games}, jugada más larga media ${(rallies / games).toFixed(1)}, smashes ${smashes}`);
  assert.ok(rallies / games >= 2, 'hay peloteo');
}
console.log('OK pinpaung');
