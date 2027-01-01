// Guerra: la arena crece con los jugadores y las partidas de bots terminan con un ganador.
import assert from 'node:assert/strict';
import { arenaSide, arenaScale, generateArena, setArena, arenaSpawn } from '../shared/arena.js';
import { WarRoom } from '../server/war.js';

assert.ok(arenaSide(2) < arenaSide(6) && arenaSide(6) < arenaSide(12), 'más jugadores, más arena');
assert.equal(arenaScale(10), 1);
assert.ok(arenaScale(90) < 1);
const arena = generateArena(5, 6);
setArena(arena, 500);
assert.ok(arena.platforms[0].w < arena.side * 0.4);

let clock = 1_000_000;
Date.now = () => clock;
const noTimers = { set: () => 0, clear() {} };
let hits = 0;
const fake = () => ({ readyState: 1, send(data) { if (/"t":"(kicked|power)"/.test(data)) hits++; } });

for (const [players, difficulty] of [[2, 'facil'], [6, 'normal'], [12, 'dificil']]) {
  let seconds = 0;
  let kos = 0;
  let early = 0;
  const games = 6;
  hits = 0;
  for (let game = 0; game < games; game++) {
    const room = new WarRoom('BOTS', false, () => {}, {}, noTimers);
    room.add(1, fake(), 'Yo', {});
    room.configure({ bots: players - 1, difficulty });
    room.startCountdown();
    // La persona se queda quieta en su sitio: envía su posición, como hace el juego.
    const me = room.players.get(1);
    while (room.phase !== 'results' && room.elapsed() < 200) {
      clock += 66;
      if (room.phase === 'playing') {
        const spot = arenaSpawn(room.course, me.slot, room.arena, room.elapsed());
        me.pos = [spot.x, 0, spot.z];
      }
      room.tick();
      if (room.phase === 'playing' && room.elapsed() < 3) early += [...room.players.values()].filter((p) => p.falls).length;
    }
    assert.equal(room.phase, 'results', 'la guerra termina');
    seconds += room.elapsed();
    kos += room.results.reduce((n, r) => n + r.kos, 0);
  }
  console.log(`${players} Pauls (${difficulty}): ${(seconds / games).toFixed(0)} s de media, ${(kos / games).toFixed(1)} derribos entre bots, ${hits} golpes y poderes vistos`);
  assert.equal(early, 0, 'nadie se cae solo nada más empezar');
  assert.ok(hits > 0, 'los bots atacan a la persona');
  if (players > 2) assert.ok(kos > 0, 'los bots se tiran entre ellos');
}
console.log('OK guerra');
