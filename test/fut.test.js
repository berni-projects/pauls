// FutPaul: partidos enteros entre bots y las reglas principales.
import assert from 'node:assert/strict';
import { FutRoom } from '../server/fut.js';
import { FUT, attackDir } from '../shared/fut.js';

const noTimers = { set: () => 0, clear() {} };

function newRoom(difficulty = 'normal') {
  const events = [];
  const ws = { readyState: 1, send: (raw) => { const m = JSON.parse(raw); if (m.t === 'futev') events.push(m); } };
  const room = new FutRoom('TEST', false, () => {}, { countdownSeconds: 0 }, noTimers);
  const human = room.add(1, ws, 'Persona');
  room.configure({ difficulty, points: 2 });
  room.startCountdown();
  room.phase = 'playing';
  return { room, human, events };
}

// Partidos completos: tiene que haber goles, saques y final.
const seen = {};
let goals = 0;
for (const difficulty of ['facil', 'normal', 'dificil']) {
  const { room, events } = newRoom(difficulty);
  assert.equal(room.players.size, 10);
  assert.equal(room.count(0), 5);
  let steps = 0;
  while (room.phase === 'playing' && steps < 20000) {
    room.stepBots(0.066);
    steps++;
    const b = room.ball;
    assert.ok([b.x, b.y, b.z].every(Number.isFinite), 'balón válido');
    assert.ok(Math.abs(b.x) < FUT.halfW + 12 && Math.abs(b.z) < FUT.halfL + 12, `balón perdido ${b.x} ${b.z}`);
  }
  assert.equal(room.phase, 'results', 'el partido debe terminar');
  for (const e of events) {
    const key = e.k === 'whistle' ? e.text : e.k;
    seen[key] = (seen[key] ?? 0) + 1;
  }
  const total = room.final.score[0] + room.final.score[1];
  goals += total;
  console.log(`${difficulty}: ${room.final.score.join('-')}${room.final.shootout ? ` (penaltis ${room.final.shootout.join('-')})` : ''}, ${Math.round(steps * 0.066)} s`);
}
console.log(seen);
assert.ok(goals > 0, 'sin goles');
for (const key of ['Saque de banda', 'Saque de centro', 'halftime', 'save', 'kick']) assert.ok(seen[key], `falta ${key}`);

// Gol: cuenta para quien ataca esa portería.
{
  const { room, human } = newRoom();
  room.fut.stage = 'play';
  room.fut.set = null;
  room.lastTouch = human;
  const side = attackDir(human.team, 1);
  for (const p of room.active()) p.pos = [15, 0, 0];
  Object.assign(room.ball, { x: 0, y: 1, z: side * (FUT.halfL - 0.5), vx: 0, vy: 0, vz: side * 20 });
  for (let i = 0; i < 20 && room.fut.stage === 'play'; i++) {
    room.ball.z += side * 0.2;
    room.checkOut();
  }
  assert.equal(room.fut.score[human.team], 1);
  assert.equal(human.goals, 1);
}

// Fuera de juego, penalti y tarjetas.
{
  const { room, human, events } = newRoom();
  const dir = attackDir(human.team, 1);
  const mates = room.active(human.team).filter((p) => p !== human);
  const rivals = room.active(1 - human.team);
  room.fut.stage = 'play';
  room.fut.set = null;
  for (const p of rivals) p.pos = [10, 0, 0];
  human.pos = [0, 0, 0];
  mates[0].pos = [3, 0, dir * 20];
  Object.assign(room.ball, { x: 0, y: FUT.ball, z: dir * 0.5 });
  room.touch(human);
  room.touch(mates[0]);
  assert.equal(room.fut.set.type, 'free');
  assert.equal(room.fut.set.team, 1 - human.team);

  room.fut.stage = 'play';
  room.fut.set = null;
  const rival = rivals.find((p) => p.role !== 0);
  rival.pos = [0, 0, dir * (FUT.halfL - 4)];
  human.pos = [0, 0, dir * (FUT.halfL - 4.5)];
  human.tackleReady = 0;
  // El rival es víctima dentro de su propio ataque: falta del defensor en su área.
  rival.pos = [0, 0, -dir * (FUT.halfL - 4)];
  human.pos = [0, 0, -dir * (FUT.halfL - 4.6)];
  room.ball = { ...room.ball, x: 12, z: 0 };
  room.tackle(human, dir < 0 ? Math.PI : 0);
  human.tackleYaw = 0;
  rival.yaw = 0;
  room.fouls();
  assert.equal(room.fut.set.type, 'penalty');
  assert.ok(events.some((e) => e.k === 'foul' && e.card), 'una entrada por detrás lleva tarjeta');
}

// La tanda de penaltis siempre acaba.
{
  const { room } = newRoom('dificil');
  room.fut.half = 2;
  room.fut.left = 0;
  room.endHalf();
  assert.equal(room.fut.half, 3);
  let steps = 0;
  while (room.phase === 'playing' && steps++ < 8000) room.stepBots(0.066);
  assert.equal(room.phase, 'results');
  assert.notEqual(room.final.winner, null, 'la tanda debe dar un ganador');
  console.log(`tanda: ${room.final.shootout.join('-')}`);
}
console.log('OK futpaul');
