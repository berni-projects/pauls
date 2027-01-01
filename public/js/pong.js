// PinPaung en tercera persona: cancha en el cielo, controles (A/D, S, F, Espacio) y efectos.
import * as THREE from 'three';
import { PP, sideOf, ballAt, arrival, bounces } from '/shared/pong.js';
import { createPaul, makeLabel, toon } from './paul.js';
import { createSky, createClouds, createBalloon } from './sky.js';
import { buildPlatform } from './world.js';
import { createParticles } from './effects.js';
import { createPongPaul } from './pongpaul.js';
import { randomLook } from '/shared/constants.js';
import { sfx } from './audio.js';

const $ = (id) => document.getElementById(id);
const RADIUS = 0.085;

function buildTable(scene) {
  const table = new THREE.Group();
  const box = (w, h, d, color, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), toon(color));
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    table.add(m);
    return m;
  };
  const top = PP.top - RADIUS;
  box(PP.halfW * 2, 0.08, PP.halfL * 2, '#1f7ae0', 0, top - 0.04, 0);
  box(PP.halfW * 2 + 0.1, 0.06, PP.halfL * 2 + 0.1, '#ffd43b', 0, top - 0.09, 0);
  for (const x of [-PP.halfW + 0.03, 0, PP.halfW - 0.03]) box(x ? 0.05 : 0.025, 0.004, PP.halfL * 2, '#ffffff', x, top + 0.001, 0);
  for (const z of [-PP.halfL + 0.03, PP.halfL - 0.03]) box(PP.halfW * 2, 0.004, 0.05, '#ffffff', 0, top + 0.001, z);
  for (const x of [-0.85, 0.85]) for (const z of [-1.45, 1.45]) box(0.12, top - 0.1, 0.12, '#3b2a6b', x, (top - 0.1) / 2, z);
  // Red.
  for (let i = 0; i <= 24; i++) box(0.012, 0.19, 0.012, '#ffffff', -PP.halfW - 0.1 + (i * (PP.halfW * 2 + 0.2)) / 24, top + 0.095, 0);
  box(PP.halfW * 2 + 0.24, 0.035, 0.03, '#ffffff', 0, top + 0.2, 0);
  for (const x of [-PP.halfW - 0.12, PP.halfW + 0.12]) box(0.05, 0.27, 0.05, '#ff4f86', x, top + 0.12, 0);
  scene.add(table);
}

export function createPong({ net, ui }) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(46, innerWidth / innerHeight, 0.1, 1500);
  const sky = createSky(scene);
  const focus = new THREE.Vector3();

  const platform = (x, y, z, w, l, section, i) => scene.add(buildPlatform({ i, type: 'checkpoint', x, y, z, w, l, h: 1.6, yaw: 0, section }, 7));
  platform(0, 0, 0, 10, 12.5, 0, 2);
  const clouds = createClouds(500, 200);
  clouds.position.z = 200;
  scene.add(clouds);
  const balloons = [createBalloon('#ff5a6e', '#ffffff'), createBalloon('#4a7dff', '#ffd43b'), createBalloon('#43d17a', '#ffffff')];
  balloons[0].position.set(-15, 5, -28);
  balloons[1].position.set(17, 9, -40);
  balloons[2].position.set(3, 14, -60);
  scene.add(...balloons);
  buildTable(scene);

  // Público: Pauls en islas vecinas que saltan con cada punto.
  const crowd = [];
  for (const side of [-1, 1]) {
    platform(side * 9.2, -0.4, -4, 4, 8, side < 0 ? 1 : 3, side + 6);
    for (let i = 0; i < 4; i++) {
      const fan = createPaul(randomLook());
      fan.group.position.set(side * (8.3 + (i % 2) * 1.2), -0.4, -1.4 - i * 1.7);
      fan.group.rotation.y = side * (Math.PI / 2) - side * 0.3;
      scene.add(fan.group);
      crowd.push({ fan, wait: i * 0.15 });
    }
  }
  let cheerUntil = 0;

  const ball = new THREE.Mesh(new THREE.SphereGeometry(RADIUS, 20, 16), toon('#fff7d6', { emissive: '#ffcf3a', emissiveIntensity: 0.55 }));
  ball.castShadow = true;
  const trail = Array.from({ length: 14 }, (_, i) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(RADIUS * (1 - i / 16), 10, 8), new THREE.MeshBasicMaterial({ color: '#ffe066', transparent: true, opacity: 0.45 * (1 - i / 14), depthWrite: false }));
    scene.add(m);
    return m;
  });
  const flat = (geometry, color, opacity) => {
    const m = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI / 2;
    scene.add(m);
    return m;
  };
  const shadow = flat(new THREE.CircleGeometry(0.1, 20), '#0b1740', 0.45);
  const landingRing = flat(new THREE.RingGeometry(0.12, 0.17, 30), '#ffffff', 0.85);
  // Ayuda para el momento del golpe: el aro se cierra sobre la diana justo cuando hay que pulsar S.
  const goalRing = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.018, 8, 32), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.8, depthTest: false }));
  const timingRing = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.014, 8, 32), new THREE.MeshBasicMaterial({ color: '#ffd43b', transparent: true, depthTest: false }));
  goalRing.renderOrder = timingRing.renderOrder = 5;
  const particles = createParticles();
  scene.add(ball, goalRing, timingRing, particles.mesh);

  let room = null;
  let myId = null;
  let mySeat = 0;
  let actors = [];
  let match = null;
  let shot = null;
  let serverX = [0, 0];
  let energy = [0.5, 0.5];
  let turbo = [0, 0];
  let keys = new Set();
  let myX = 0;
  let sentX = 0;
  let sendIn = 0;
  let lastSwing = 0;
  let bounced = 0;
  let shake = 0;
  let punch = 0;
  let camX = 0;
  let popTimer = 0;

  const held = () => (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);

  function pop(text, kind = '', ms = 900) {
    const node = $('pp-pop');
    node.textContent = text;
    node.className = kind;
    node.hidden = false;
    node.style.animation = 'none';
    void node.offsetWidth;
    node.style.animation = '';
    clearTimeout(popTimer);
    popTimer = setTimeout(() => { node.hidden = true; }, ms);
  }

  function scoreboard() {
    if (!match || !room) return;
    for (let i = 0; i < 2; i++) {
      // A la izquierda siempre uno mismo.
      const seat = i ? 1 - mySeat : mySeat;
      const p = room.players.find((q) => q.seat === seat);
      $(`pp-name-${i}`).textContent = `${match.server === seat ? '🏓 ' : ''}${p?.name ?? ''}`;
      $(`pp-score-${i}`).textContent = match.score[seat];
    }
    $('pp-target').textContent = `a ${room.points}`;
    const mine = match.server === mySeat;
    $('pp-hint').hidden = match.stage !== 'serve';
    $('pp-hint').textContent = mine ? 'Pulsa F para sacar (con A o D eliges el lado)' : 'Saca tu rival…';
  }

  function clearActors() {
    for (const a of actors) {
      if (!a) continue;
      scene.remove(a.paul.group);
      a.label?.userData.dispose();
    }
    actors = [];
  }

  return {
    scene,
    camera,
    start(data, id) {
      room = data;
      myId = id;
      mySeat = data.players.find((p) => p.id === id)?.seat ?? 0;
      clearActors();
      for (const p of data.players) {
        const paul = createPongPaul(p.look);
        const s = sideOf(p.seat);
        paul.group.position.set(0, 0, s * PP.standZ);
        paul.group.rotation.y = s === 1 ? 0 : Math.PI;
        paul.group.scale.setScalar(0.95);
        let label = null;
        if (p.id !== id) {
          label = makeLabel(p.name);
          label.position.y = 2.2;
          paul.group.add(label);
        }
        scene.add(paul.group);
        actors[p.seat] = { paul, label, x: 0, vx: 0 };
      }
      match = null;
      shot = null;
      keys = new Set();
      myX = sentX = camX = 0;
      serverX = [0, 0];
      turbo = [0, 0];
      $('pp-pop').hidden = true;
    },
    stop() {
      room = null;
      keys.clear();
      clearActors();
    },
    onMessage(msg) {
      if (!room) return;
      if (msg.t === 'match') {
        const first = !match;
        match = msg;
        shot = msg.shot;
        if (msg.stage === 'serve') for (const a of actors) a?.paul.calm();
        if (first) pop(msg.server === mySeat ? '¡Sacas tú!' : '¡A jugar!', 'go', 1300);
        scoreboard();
      } else if (msg.t === 'shot') {
        shot = msg.shot;
        bounced = 0;
        const actor = actors[shot.seat];
        const from = shot.points[0];
        const local = (from.x - serverX[shot.seat]) * sideOf(shot.seat);
        if (shot.serve) {
          actor?.paul.swing('saque');
          sfx.beep();
          return;
        }
        // El propio golpe ya se animó al pulsar; el smash cambia la animación.
        if (shot.seat !== mySeat || shot.smash) actor?.paul.swing(shot.smash ? 'smash' : local >= 0 ? 'derecha' : 'reves');
        particles.burst(from.x, from.y, from.z, shot.smash ? ['#ff5a2a', '#ffd43b', '#ffffff'] : shot.perfect ? ['#ffd43b', '#ffffff'] : ['#ffffff', '#bfe9ff'], shot.smash ? 46 : shot.perfect ? 26 : 10, { speed: shot.smash ? 6 : 3, up: 2, size: 0.08, life: 0.45 });
        if (shot.smash) {
          sfx.smash();
          shake = 0.55;
          punch = 1;
          pop('¡SMASH!', 'smash');
        } else {
          sfx.pock(shot.perfect);
          if (shot.seat === mySeat) pop(shot.out ? (msg.timing === 'pronto' ? '¡Muy pronto!' : '¡Muy tarde!') : shot.perfect ? '¡PERFECTO!' : msg.timing === 'pronto' ? 'Pronto' : msg.timing === 'tarde' ? 'Tarde' : '¡Bien!', shot.out ? 'bad' : shot.perfect ? 'great' : '');
        }
        if (msg.rally > 0 && msg.rally % 8 === 0) pop(`¡${msg.rally} golpes seguidos!`, 'great');
      } else if (msg.t === 'swing') {
        if (msg.seat !== mySeat && shot) actors[msg.seat]?.paul.swing('derecha');
      } else if (msg.t === 'point') {
        const won = msg.seat === mySeat;
        actors[msg.seat]?.paul.cheer();
        actors[1 - msg.seat]?.paul.sad();
        cheerUntil = performance.now() + 1800;
        if (won) sfx.checkpoint();
        else sfx.fall();
        const reason = { fuera: '¡Fuera!', smash: '¡Imparable!', saque: '¡Saque directo!', fallo: '' }[msg.reason];
        pop(`${reason ? `${reason} ` : ''}${won ? '¡Punto tuyo!' : 'Punto rival'}`, won ? 'great' : 'bad', 1600);
        const z = sideOf(msg.seat) * PP.standZ;
        particles.burst(serverX[msg.seat], 2.1, z, ['#ff5a6e', '#ffd43b', '#43d17a', '#4a7dff', '#ff6fc4'], 70, { speed: 2.6, up: 3, size: 0.07, life: 1.1 });
      } else if (msg.t === 'pp') {
        serverX = msg.x;
        energy = msg.energy;
      } else if (msg.t === 'turbo') {
        turbo[msg.seat] = msg.until;
        if (msg.seat !== mySeat) sfx.boost();
      } else if (msg.t === 'emote') {
        const p = room.players.find((q) => q.id === msg.id);
        if (p) actors[p.seat]?.paul[msg.e === 1 ? 'cheer' : msg.e === 2 ? 'cheer' : 'sad']();
      }
    },
    onKey(code, down) {
      if (!down) {
        keys.delete(code);
        return;
      }
      keys.add(code);
      if (!room || !match) return;
      const now = net.serverNow();
      if (code === 'KeyF') {
        if (match.stage === 'serve' && match.server === mySeat) net.send({ t: 'serve', x: myX, held: held() });
      } else if (code === 'KeyS' || code === 'ArrowDown') {
        if (now - lastSwing < PP.swingCooldown * 1000) return;
        lastSwing = now;
        // La animación sale al instante; la sala decide si hubo contacto.
        const incoming = shot && shot.seat !== mySeat ? ballAt(shot, arrival(shot)) : null;
        const local = incoming ? (incoming.x - myX) * sideOf(mySeat) : 0.3;
        actors[mySeat]?.paul.swing(now < turbo[mySeat] ? 'smash' : local >= 0 ? 'derecha' : 'reves');
        sfx.swish();
        net.send({ t: 'swing', at: now, x: myX, held: held() });
      } else if (code === 'Space') {
        if (now < turbo[mySeat] || energy[mySeat] < PP.turboCost) return;
        turbo[mySeat] = now + PP.turboSeconds * 1000;
        energy[mySeat] -= PP.turboCost;
        sfx.boost();
        net.send({ t: 'boost' });
      }
    },
    releaseKeys() {
      keys.clear();
    },
    update(dt) {
      sky.update(dt, focus);
      particles.update(dt);
      balloons.forEach((b, i) => { b.position.y += Math.sin(performance.now() / 1600 + i * 2) * dt * 0.5; });
      const cheering = performance.now() < cheerUntil;
      for (const { fan, wait } of crowd) fan.update(dt, { emote: cheering ? 3 : (performance.now() / 1000 + wait * 20) % 11 < 2 ? 1 : 0 });
      if (!room) return;

      const now = net.serverNow();
      const s = sideOf(mySeat);
      const speed = now < turbo[mySeat] ? PP.turbo : PP.speed;
      const before = myX;
      // Frenada y arranque cortos para que no se sienta rígido.
      const me = actors[mySeat];
      if (me) {
        me.wish = (me.wish ?? 0) + (held() * s * speed - (me.wish ?? 0)) * Math.min(1, dt * 18);
        myX = Math.max(-PP.limitX, Math.min(PP.limitX, myX + me.wish * dt));
        serverX[mySeat] = myX;
      }
      sendIn -= dt;
      if (sendIn <= 0 && Math.abs(myX - sentX) > 0.005) {
        sendIn = 0.033;
        sentX = myX;
        net.send({ t: 'move', x: Math.round(myX * 100) / 100 });
      }

      const at = shot ? ballAt(shot, now) : null;
      const server = match && match.stage === 'serve' ? match.server : null;
      if (at) ball.position.set(at.x, at.y, at.z);
      else if (server !== null) {
        const side = sideOf(server);
        ball.position.set((server === mySeat ? myX : serverX[server]) - side * 0.28, 1.1 + Math.abs(Math.sin(now / 220)) * 0.05, side * (PP.standZ - 0.3));
      }
      ball.visible = at !== null || server !== null;
      ball.rotation.x += dt * 14;

      for (let seat = 0; seat < 2; seat++) {
        const a = actors[seat];
        if (!a) continue;
        const x = seat === mySeat ? myX : a.x + (serverX[seat] - a.x) * Math.min(1, dt * 18);
        const vx = ((x - (seat === mySeat ? before : a.x)) / Math.max(dt, 0.001)) * sideOf(seat);
        a.vx += (vx - a.vx) * Math.min(1, dt * 14);
        a.x = x;
        let prepare = 0;
        let side = 'derecha';
        if (shot && !shot.out && shot.seat !== seat && match?.stage === 'rally') {
          const left = (arrival(shot) - now) / 1000;
          if (left < 0.6 && left > -PP.late) {
            prepare = Math.min(1, (0.6 - left) / 0.3);
            side = (ballAt(shot, arrival(shot)).x - x) * sideOf(seat) >= 0 ? 'derecha' : 'reves';
          }
        }
        // El cuerpo se coloca a un lado de la pelota (derecha o revés) para no taparla.
        const offset = (side === 'derecha' ? -0.5 : 0.5) * sideOf(seat);
        a.offset = (a.offset ?? offset) + (offset - (a.offset ?? offset)) * Math.min(1, dt * 9);
        a.paul.group.position.x = x + a.offset;
        a.paul.update(dt, { vx: a.vx, prepare, side, look: ball.visible ? ball.position : null, boost: now < turbo[seat] });
        if (now < turbo[seat] && Math.abs(a.vx) > 1) particles.burst(x + a.offset, 0.15, sideOf(seat) * PP.standZ, ['#6fe8ff', '#ffffff'], 2, { speed: 0.8, up: 0.6, size: 0.1, life: 0.3 });
      }

      // Estela, sombra, botes y ayudas.
      for (let i = trail.length - 1; i >= 0; i--) {
        trail[i].visible = !!at;
        if (at) trail[i].position.copy(ballAt(shot, now - (i + 1) * 9));
        if (at) trail[i].material.color.set(shot.smash ? '#ff5a2a' : shot.perfect ? '#ffd43b' : '#ffffff');
      }
      const onTable = Math.abs(ball.position.x) < PP.halfW && Math.abs(ball.position.z) < PP.halfL;
      shadow.visible = ball.visible;
      shadow.position.set(ball.position.x, onTable ? PP.top - RADIUS + 0.008 : 0.02, ball.position.z);
      shadow.scale.setScalar(Math.max(0.4, 1.4 - ball.position.y * 0.4));

      const incoming = shot && !shot.out && shot.seat !== mySeat && match?.stage === 'rally' ? shot : null;
      let spot = null;
      if (shot) {
        const hits = bounces(shot);
        while (bounced < hits.length && now >= hits[bounced].t) {
          if (now - hits[bounced].t < 200) {
            sfx.table();
            particles.burst(hits[bounced].x, PP.top - 0.05, hits[bounced].z, ['#ffffff'], 6, { speed: 1.4, up: 0.8, size: 0.05, life: 0.25 });
          }
          bounced++;
        }
        spot = hits.find((h) => h.t > now && !shot.out);
      }
      landingRing.visible = !!spot;
      if (spot) {
        landingRing.position.set(spot.x, PP.top - RADIUS + 0.012, spot.z);
        landingRing.scale.setScalar(1 + Math.min(1.5, (spot.t - now) / 400));
      }
      const left = incoming ? (arrival(incoming) - now) / 1000 : -1;
      goalRing.visible = timingRing.visible = !!incoming && left < 0.7 && left > -PP.late;
      if (goalRing.visible) {
        const end = ballAt(incoming, arrival(incoming));
        const reach = Math.abs(end.x - myX) <= PP.reach;
        goalRing.position.set(end.x, end.y, end.z);
        timingRing.position.copy(goalRing.position);
        timingRing.scale.setScalar(1 + Math.max(0, left) * 3);
        goalRing.material.color.set(!reach ? '#ff4f5e' : Math.abs(left) < PP.perfect * 1.5 ? '#43e06f' : '#ffffff');
        goalRing.quaternion.copy(camera.quaternion);
        timingRing.quaternion.copy(camera.quaternion);
      }

      // Cámara en tercera persona, por detrás y por encima del propio Paul.
      shake *= Math.exp(-dt * 6);
      punch *= Math.exp(-dt * 4);
      camX += (myX * 0.55 - camX) * Math.min(1, dt * 4);
      const narrow = Math.max(1, 1.45 / camera.aspect);
      camera.position.set(
        camX + (Math.random() - 0.5) * shake * 0.25,
        4.35 * (0.6 + narrow * 0.4) + (Math.random() - 0.5) * shake * 0.25,
        s * 6.4 * narrow,
      );
      camera.lookAt(camX * 0.35 + (at?.x ?? 0) * 0.08, 0.65, -s * 0.35);
      const fov = 46 - punch * 5;
      if (Math.abs(camera.fov - fov) > 0.01) {
        camera.fov = fov;
        camera.updateProjectionMatrix();
      }

      $('pp-energy').style.width = `${energy[mySeat] * 100}%`;
      $('pp-boost').classList.toggle('ready', energy[mySeat] >= PP.turboCost);
      $('pp-boost').classList.toggle('on', now < turbo[mySeat]);
    },
    resize() {
      camera.aspect = innerWidth / innerHeight;
      camera.updateProjectionMatrix();
    },
    debug: () => ({ match, shot, mySeat, myX, energy, myId }),
  };
}
