// Modo kartings en el navegador: simula el kart propio, dibuja a los demás y la cámara.
import * as THREE from 'three';
import { buildKart, buildTrackMesh } from './kartmodel.js';
import { createSky, createClouds, createBalloon, SKIES } from './sky.js';
import { makeLabel } from './paul.js';
import { sfx, setWind, setEngine } from './audio.js';
import { buildTrack } from '/shared/kartrack.js';
import {
  KART, createKartBody, placeKart, stepKart, kartLost, bumpKart, crossedGate, raceScore, bumpShare, rotate, botDrive, KART_SKILLS,
} from '/shared/kart.js';

const DELAY = 140;
const $ = (id) => document.getElementById(id);
const clockText = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;

export function createKarting({ net, ui, settings }) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.1, 2000);
  const sky = createSky(scene);
  scene.fog.near = 120;
  scene.fog.far = 520;

  const clouds = createClouds(900, 300, 60, [], -18);
  clouds.position.z = 250;
  scene.add(clouds);
  const balloons = [[-60, 20, -130, '#ff5a6e'], [190, 30, -60, '#4a7dff'], [60, 45, 140, '#ffd43b'], [40, 35, -300, '#9b5cff']].map(([x, y, z, color]) => {
    const b = createBalloon(color, '#ffffff');
    b.position.set(x, y, z);
    scene.add(b);
    return b;
  });

  let track = null;
  let trackMesh = null;
  let room = null;
  let myId = null;
  let body = null;
  let passed = 0;
  let running = false;
  let time = 0;
  let acc = 0;
  let sent = 0;
  let lapStart = 0;
  let bestLap = Infinity;
  let toastUntil = 0;
  let lastCount = '';
  let hood = false;
  let resetWait = 0;
  let lastHit = 0;
  let mapBase = null;
  const keys = new Set();
  const others = new Map(); // id -> { model, label, history }
  let mine = null;
  const camPos = new THREE.Vector3();
  const camUp = new THREE.Vector3(0, 1, 0);
  const camDir = new THREE.Vector3(0, 0, -1);
  const tmp = new THREE.Vector3();
  const q = new THREE.Quaternion();

  const toast = (text, seconds = 2) => {
    $('kt-toast').textContent = text;
    $('kt-toast').hidden = false;
    toastUntil = time + seconds;
  };

  function loadTrack(id) {
    if (track?.id === id) return;
    if (trackMesh) {
      scene.remove(trackMesh);
      trackMesh.traverse((o) => { if (o.isMesh && o.material.vertexColors) { o.geometry.dispose(); o.material.dispose(); } });
    }
    track = buildTrack(id);
    trackMesh = buildTrackMesh(track);
    scene.add(trackMesh);
    sky.setSection(track.theme.sky);
    scene.fog.color.set(SKIES[track.theme.sky][2]);
    mapBase = drawMap();
  }

  // Plano de la pista visto desde arriba, dibujado una vez.
  function drawMap() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 180;
    const xs = track.samples.map((s) => s.p[0]);
    const zs = track.samples.map((s) => s.p[2]);
    const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    const k = 164 / Math.max(x1 - x0, z1 - z0);
    const point = (p) => [90 + (p[0] - (x0 + x1) / 2) * k, 90 + (p[2] - (z0 + z1) / 2) * k];
    const ctx = canvas.getContext('2d');
    ctx.lineCap = 'round';
    for (const [width, color] of [[9, 'rgba(43,29,82,.85)'], [4, '#ffffff']]) {
      ctx.lineWidth = width;
      ctx.strokeStyle = color;
      ctx.beginPath();
      track.samples.forEach((s, i) => {
        const next = track.samples[(i + 1) % track.samples.length];
        if (s.gap) return;
        ctx.moveTo(...point(s.p));
        ctx.lineTo(...point(next.p));
      });
      ctx.stroke();
    }
    return { canvas, point };
  }

  function clear() {
    for (const o of others.values()) remove(o);
    others.clear();
    if (mine) {
      scene.remove(mine.group);
      mine.dispose();
      mine = null;
    }
    body = null;
  }
  function remove(o) {
    scene.remove(o.model.group);
    o.model.dispose();
    o.label.userData.dispose();
  }

  function sync(data) {
    room = data;
    const ids = new Set();
    for (const p of data.players) {
      if (p.spectator || !p.grid) continue;
      ids.add(p.id);
      if (p.id === myId || others.has(p.id)) continue;
      const model = buildKart(p.look);
      const label = makeLabel(p.name);
      label.position.y = 1.55;
      model.group.add(label);
      const s = track.samples[p.grid.i];
      model.group.position.set(...s.p).addScaledVector(tmp.set(...s.r), p.grid.side).addScaledVector(tmp.set(...s.n), 0.43);
      model.group.lookAt(tmp.set(...s.t).multiplyScalar(-1).add(model.group.position));
      scene.add(model.group);
      others.set(p.id, { model, label, history: [], spin: 0, state: null, mass: p.look.kart.weight });
    }
    for (const [id, o] of others) {
      if (ids.has(id)) continue;
      remove(o);
      others.delete(id);
    }
  }

  function start(data, id) {
    clear();
    myId = id;
    loadTrack(data.level);
    running = true;
    passed = 0;
    acc = sent = time = 0;
    bestLap = Infinity;
    lastCount = '';
    keys.clear();
    const me = data.players.find((p) => p.id === id);
    if (me?.grid && !me.spectator) {
      body = createKartBody(me.look.kart);
      placeKart(body, track, me.grid.i, me.grid.side);
      mine = buildKart(me.look);
      scene.add(mine.group);
    }
    $('kt-lap-best').textContent = '';
    $('kt-toast').hidden = true;
    $('kt-count').hidden = true;
    sync(data);
    const s = track.samples[me?.grid?.i ?? 0];
    camDir.set(...s.t);
    camUp.set(0, 1, 0);
    camPos.set(...s.p).addScaledVector(camDir, -8).addScaledVector(camUp, 3.5);
  }

  function respawn() {
    if (!body || resetWait > 0) return;
    resetWait = 1.2;
    const moving = room.phase === 'playing';
    const gate = track.gates[passed % track.gates.length];
    placeKart(body, track, gate, 0, moving ? KART.respawnSpeed : 0);
    sfx.fall();
    ui.flash();
  }

  function input() {
    const down = (...codes) => (codes.some((c) => keys.has(c)) ? 1 : 0);
    return {
      throttle: down('KeyW', 'ArrowUp'),
      brake: down('KeyS', 'ArrowDown'),
      steer: down('KeyD', 'ArrowRight') - down('KeyA', 'ArrowLeft'),
      hand: !!down('Space'),
      boost: !!down('ShiftLeft', 'ShiftRight'),
    };
  }

  function simulate(dt) {
    const me = room.players.find((p) => p.id === myId);
    const finished = me?.finishedAt !== null && me?.finishedAt !== undefined;
    const now = net.serverNow();
    const waiting = room.phase === 'countdown' && now < room.startAt;
    acc += dt;
    const events = [];
    while (acc >= KART.step) {
      acc -= KART.step;
      if (waiting) continue; // en la parrilla, quieto hasta la salida
      // Al cruzar la meta el kart sigue solo, tranquilo.
      const drive = finished ? { ...botDrive(body, track, KART_SKILLS.facil, 2, time), boost: false } : input();
      stepKart(body, drive, track, KART.step, events);
      for (const o of others.values()) {
        if (!o.state) continue;
        const hit = bumpKart(body, o.state.p, o.state.v, bumpShare(body.stats.mass, o.mass));
        if (hit > 3) events.push({ type: 'hit', force: hit });
      }
      if (!finished && crossedGate(track, body, passed)) {
        passed++;
        net.send({ t: 'kgate', n: passed });
        gatePassed();
      }
      if (kartLost(body, track)) {
        resetWait = 0;
        respawn();
      }
    }
    for (const e of events) {
      if (e.type === 'pad') sfx.boost();
      if (e.type === 'hit' && time - lastHit > 0.25) { lastHit = time; sfx.thud(); }
      if (e.type === 'land' && e.air > 0.7) { toast(`¡Salto de ${e.air.toFixed(1)} s! +boost`, 1.6); sfx.land(6); }
    }
    resetWait -= dt;
  }

  function gatePassed() {
    const per = track.gates.length;
    if (passed % per) return sfx.click();
    const lap = (net.serverNow() - lapStart) / 1000;
    lapStart = net.serverNow();
    bestLap = Math.min(bestLap, lap);
    $('kt-lap-best').textContent = `Mejor vuelta ${clockText(bestLap)}`;
    const total = room.points;
    if (passed >= per * total) {
      toast('¡Meta!', 4);
      return sfx.finish();
    }
    toast(passed / per === total - 1 ? '¡Última vuelta!' : `Vuelta en ${clockText(lap)}`, 2.5);
    return sfx.checkpoint();
  }

  // Los demás se dibujan un poco en el pasado, entre dos envíos del servidor.
  function drawOthers(dt) {
    const when = net.serverNow() - DELAY;
    for (const o of others.values()) {
      const list = o.history;
      if (!list.length) continue;
      let a = list[0];
      let b = list[list.length - 1];
      for (let i = list.length - 2; i >= 0; i--) {
        if (list[i].time <= when) { a = list[i]; b = list[i + 1]; break; }
      }
      const k = Math.max(0, Math.min(1.5, (when - a.time) / (b.time - a.time || 1)));
      const far = Math.hypot(b.k[0] - a.k[0], b.k[1] - a.k[1], b.k[2] - a.k[2]) > 12;
      const u = far ? b.k : a.k;
      const p = [0, 1, 2].map((n) => u[n] + (b.k[n] - u[n]) * k);
      o.model.group.position.set(...p);
      // Pegado a la cámara, el cartel taparía la vista.
      o.label.visible = camera.position.distanceToSquared(o.model.group.position) > 64;
      o.model.group.quaternion.set(u[3], u[4], u[5], u[6]).slerp(q.set(b.k[3], b.k[4], b.k[5], b.k[6]), Math.min(1, k));
      const v = b.k.slice(7, 10);
      o.state = { p, v };
      o.spin += (Math.hypot(...v) / KART.radius) * dt;
      const grounded = !(b.k[11] & 4);
      const rest = grounded ? 0.063 : 0;
      o.model.pose([rest, rest, rest, rest], b.k[10], o.spin, !!(b.k[11] & 1), time);
    }
  }

  function moveCamera(dt) {
    const followed = body ? null : others.values().next().value;
    let position;
    let velocity;
    let quaternion;
    if (body) {
      position = body.p;
      velocity = body.v;
      quaternion = body.q;
    } else if (followed?.state) {
      position = followed.state.p;
      velocity = followed.state.v;
      quaternion = followed.model.group.quaternion.toArray();
    } else return null;

    const speed = Math.hypot(...velocity);
    const nose = rotate(quaternion, 0, 0, -1);
    const at = track.samples[body ? body.hint : 0];
    // Detrás del kart: mira hacia donde va (así se ve el derrape) y usa el "arriba" de la pista.
    const aim = tmp.set(nose[0], nose[1], nose[2]);
    if (speed > 6) aim.multiplyScalar(0.45).addScaledVector(new THREE.Vector3(...velocity).divideScalar(speed), 0.55);
    aim.normalize();
    camDir.lerp(aim, Math.min(1, dt * 5)).normalize();
    const up = new THREE.Vector3(...(body && body.grounded ? at.n : [0, 1, 0]));
    camUp.lerp(up, Math.min(1, dt * (body?.grounded ? 6 : 1.5))).normalize();
    const focus = new THREE.Vector3(...position);
    if (hood && body) {
      const head = rotate(body.q, 0, 0.72, 0.12);
      camera.position.set(position[0] + head[0], position[1] + head[1], position[2] + head[2]);
      camera.up.set(...rotate(body.q, 0, 1, 0));
      camera.lookAt(tmp.set(...nose).multiplyScalar(10).add(camera.position));
    } else {
      const wanted = focus.clone().addScaledVector(camDir, -5.2 - speed * 0.035).addScaledVector(camUp, 2.15);
      camPos.lerp(wanted, Math.min(1, dt * 12));
      if (camPos.distanceTo(focus) > 14) camPos.copy(wanted);
      camera.position.copy(camPos);
      camera.up.copy(camUp);
      camera.lookAt(focus.addScaledVector(camDir, 3.5).addScaledVector(camUp, 0.7));
    }
    const fov = (settings.fov ?? 78) - 10 + Math.min(18, speed * 0.38) + (body?.boosting ? 6 : 0);
    camera.fov += (fov - camera.fov) * Math.min(1, dt * 4);
    camera.updateProjectionMatrix();
    return focus;
  }

  function hud() {
    const me = room.players.find((p) => p.id === myId);
    const per = track.gates.length;
    const total = room.points;
    const now = net.serverNow();
    const elapsed = Math.max(0, (now - room.startAt) / 1000);
    const speed = body ? Math.hypot(...body.v) : 0;
    $('kt-speed').textContent = Math.round(speed * 3.6);
    $('kt-nitro').style.width = `${(body?.nitro ?? 0) * 100}%`;
    $('kt-nitro').parentElement.classList.toggle('on', !!body?.boosting);
    $('kt-drift').hidden = !body?.drift;
    $('kt-time').textContent = clockText(me?.finishedAt ?? elapsed);
    $('kt-lap').textContent = `Vuelta ${Math.min(total, Math.floor((body ? passed : 0) / per) + 1)}/${total}`;
    const chase = room.firstFinish !== null && me?.finishedAt === null ? Math.ceil(30 - (elapsed - room.firstFinish)) : 0;
    $('kt-chase').textContent = chase > 0 ? `Quedan ${chase} s` : '';

    // Posición: cuánta pista lleva recorrida cada uno.
    const order = room.players.filter((p) => !p.spectator && p.grid).map((p) => {
      let score = p.progress;
      if (p.id === myId && body) score = raceScore(track, passed, body.hint);
      return { p, score: p.finishedAt !== null ? 1e6 - p.finishedAt : score };
    }).sort((a, b) => b.score - a.score);
    const place = order.findIndex((e) => e.p.id === myId) + 1;
    $('kt-place').textContent = place ? `${place}º` : 'Mirando';

    const ctx = $('kt-map').getContext('2d');
    ctx.clearRect(0, 0, 180, 180);
    ctx.drawImage(mapBase.canvas, 0, 0);
    const dot = (p, color, r) => {
      const [x, y] = mapBase.point(p);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    };
    for (const [id, o] of others) if (o.state) dot(o.state.p, room.players.find((p) => p.id === id)?.look.kart.paint ?? '#fff', 4);
    if (body) dot(body.p, '#ffd43b', 6);

    const left = (room.startAt - now) / 1000;
    let text = '';
    if (left > 0 && left <= 3) text = String(Math.ceil(left));
    else if (left <= 0 && left > -1) text = '¡YA!';
    if (text !== lastCount) {
      lastCount = text;
      const node = $('kt-count');
      node.hidden = !text;
      node.textContent = text;
      if (text) {
        node.style.animation = 'none';
        void node.offsetWidth;
        node.style.animation = '';
        if (text === '¡YA!') {
          sfx.go();
          lapStart = room.startAt;
        } else sfx.beep();
      }
    }
    if (time > toastUntil) $('kt-toast').hidden = true;
  }

  return {
    scene,
    camera,
    start,
    onRoom(data) {
      if (running) sync(data);
    },
    stop() {
      if (!running) return;
      running = false;
      clear();
      setEngine(0, 0, 0);
      setWind(0);
    },
    onMessage(msg) {
      if (!running || msg.t !== 'karts') return;
      for (const [id, ...k] of msg.karts) {
        const o = others.get(id);
        if (!o) continue;
        o.history.push({ time: msg.now, k });
        if (o.history.length > 20) o.history.shift();
      }
    },
    onKey(code, down) {
      if (!down) return keys.delete(code);
      if (!running) return false;
      keys.add(code);
      if (code === 'KeyR') respawn();
      return true;
    },
    releaseKeys: () => keys.clear(),
    toggleView() {
      hood = !hood;
      toast(hood ? 'Cámara de piloto' : 'Cámara trasera', 1.2);
    },
    update(dt) {
      if (!running) return;
      time += dt;
      if (body) {
        simulate(Math.min(dt, 0.1));
        mine.group.position.set(...body.p);
        mine.group.quaternion.set(...body.q);
        mine.pose(body.comp, body.steer, body.spin, body.boosting, time);
        mine.paul.head.visible = !hood; // desde los ojos del piloto, su cabeza no estorba
        if ((sent += dt) >= 0.05 && room.phase !== 'results') {
          sent = 0;
          const flags = (body.boosting ? 1 : 0) | (body.drift ? 2 : 0) | (body.grounded ? 0 : 4);
          net.send({ t: 'kstate', k: [...body.p, ...body.q, ...body.v, body.steer, flags].map((v) => Math.round(v * 1000) / 1000) });
        }
      }
      drawOthers(dt);
      const focus = moveCamera(dt);
      hud();
      if (body) {
        const speed = Math.hypot(...body.v);
        const drive = input();
        setEngine(Math.min(1, speed / 42), drive.throttle || body.boosting ? 1 : 0.35, body.drift ? Math.min(1, body.drift * 2) : 0);
        setWind(Math.min(0.5, speed / 80) + (body.grounded ? 0 : 0.35));
      }
      balloons.forEach((b, i) => { b.position.y += Math.sin(time * 0.5 + i * 2) * dt * 0.6; });
      if (focus) sky.update(dt, focus);
    },
    resize() {
      camera.aspect = innerWidth / innerHeight;
      camera.updateProjectionMatrix();
    },
    // Solo para depurar y hacer capturas.
    debug: { get body() { return body; }, get passed() { return passed; }, autopilot: (t) => botDrive(body, track, KART_SKILLS.normal, 0, t), keys },
  };
}
