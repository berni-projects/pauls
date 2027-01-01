// FutPaul en el navegador: primera persona o cámara de televisión, controles, marcador y radar.
import * as THREE from 'three';
import { FUT, TEAMS, attackDir, pitchCourse } from '/shared/fut.js';
import { PHYS } from '/shared/constants.js';
import { createBody, createWorld, stepBody, launch } from '/shared/physics.js';
import { createPaul, makeLabel, toon } from './paul.js';
import { createSky } from './sky.js';
import { createParticles } from './effects.js';
import { createStadium, createBallMesh } from './futstadium.js';
import { sfx } from './audio.js';

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const CHARGE = 0.9; // segundos para el tiro a máxima potencia
const SUPER_COOLDOWN = 25;
const TACKLE_COOLDOWN = 2.5;
const PARTS = ['', '1.ª parte', '2.ª parte', 'Penaltis'];

const kit = (look, team, keeper) => ({ ...look, color: keeper ? TEAMS[team].keeper : TEAMS[team].color, accent: TEAMS[team].color, skin: 'ninguna', extra: 'ninguno' });

export function createFut({ net, settings }) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.1, 1500);
  const sky = createSky(scene);
  const stadium = createStadium(scene);
  const particles = createParticles();
  const ballMesh = createBallMesh();
  const flat = (color, opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });
  const ringAt = (inner, outer, color, opacity = 0.85) => {
    const m = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 32), flat(color, opacity));
    m.rotation.x = -Math.PI / 2;
    scene.add(m);
    return m;
  };
  const ballShadow = ringAt(0, 0.34, '#1c1438', 0.45);
  const ballRing = ringAt(0.46, 0.6, '#ffffff');
  const zone = ringAt(0.96, 1, '#ff4763', 0.7); // distancia que deben guardar los rivales
  scene.add(particles.mesh, ballMesh);

  // Ayudas para apuntar: mira del ratón, línea de tiro, receptor del pase y flecha sobre tu Paul.
  const reticle = ringAt(0.35, 0.5, '#fff27a');
  const passRing = ringAt(0.75, 0.95, '#fff27a');
  const aimLine = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.02, 1), flat('#ffffff', 0.8));
  const marker = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.55, 4), new THREE.MeshBasicMaterial({ color: '#fff27a' }));
  marker.rotation.x = Math.PI;
  reticle.visible = passRing.visible = aimLine.visible = marker.visible = false;
  scene.add(aimLine, marker);
  const raycaster = new THREE.Raycaster();
  const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const pointer = new THREE.Vector2(0.4, 0);
  const aim = new THREE.Vector3();
  const hitPoint = new THREE.Vector3();
  const focus = new THREE.Vector3();
  const seen = new THREE.Vector3();
  const VIEW = Math.PI / 2; // la cámara mira hacia -x: W es el fondo del campo y D la derecha

  // Árbitro, con la tarjeta en alto cuando amonesta.
  const referee = createPaul({ color: '#23202e', eyes: '#2f7de0', hair: '#4a2b1a', accent: '#ffd43b', style: 'corto', beard: 'bigote', glasses: 'ninguna', hat: 'gorra', extra: 'ninguno', skin: 'ninguna', weight: 78 });
  const card = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.4, 0.03), new THREE.MeshBasicMaterial({ color: '#ffd43b' }));
  card.position.set(0.35, 2.15, 0);
  card.visible = false;
  referee.group.add(card);
  scene.add(referee.group);

  const world = createWorld(pitchCourse());
  const body = createBody();
  const keys = new Set();
  const players = new Map();
  let room = null;
  let myId = null;
  let state = null; // estado del partido que manda la sala
  let facing = 0;
  let wide = false;
  let pitch = -0.3; // hacia dónde miras en primera persona (el rumbo es `facing`)
  let ballLock = false;
  const firstPerson = () => !settings.futTv;
  let height = 1;
  let charging = null;
  let stamina = 1;
  let accumulator = 0;
  let sendIn = 0;
  let jumpQueued = false;
  let tackleReady = 0;
  let superReady = 0;
  let cardUntil = 0;
  let emote = 0;
  let emoteUntil = 0;
  let time = 0;
  const lastBall = new THREE.Vector3();
  const ball = new THREE.Vector3(0, FUT.ball, 0);

  const me = () => room?.players.find((p) => p.id === myId);
  const nameOf = (id) => room?.players.find((p) => p.id === id)?.name ?? 'Alguien';

  let toastTimer = 0;
  let bannerTimer = 0;
  function toast(text) {
    $('fb-toast').textContent = text;
    $('fb-toast').hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { $('fb-toast').hidden = true; }, 2200);
  }
  function banner(title, subtitle = '', color = '#ffd43b', ms = 2500) {
    $('fb-title').textContent = title;
    $('fb-title').style.color = color;
    $('fb-sub').textContent = subtitle;
    $('fb-banner').hidden = false;
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => { $('fb-banner').hidden = true; }, ms);
  }

  function removePlayer(id) {
    const p = players.get(id);
    if (!p) return;
    scene.remove(p.paul.group, p.ring);
    p.paul.dispose();
    p.label?.userData.dispose();
    players.delete(id);
  }

  // Crea o actualiza el Paul de cada jugador con la camiseta de su equipo.
  function sync() {
    const ids = new Set(room.players.map((p) => p.id));
    for (const id of [...players.keys()]) if (!ids.has(id)) removePlayer(id);
    for (const p of room.players) {
      if (p.team === undefined) continue;
      const signature = JSON.stringify([p.look, p.team, p.role, p.name]);
      if (players.get(p.id)?.signature !== signature) {
        removePlayer(p.id);
        const paul = createPaul(kit(p.look, p.team, p.role === 0));
        let label = null;
        if (p.id !== myId) {
          label = makeLabel(p.name, p.team ? '#a9c2ff' : '#ffc08a');
          label.position.y = 2.15;
          paul.group.add(label);
        }
        const ring = ringAt(0.45, 0.6, p.id === myId ? '#fff27a' : TEAMS[p.team].color);
        paul.group.visible = ring.visible = false;
        scene.add(paul.group);
        players.set(p.id, { paul, label, ring, signature, last: new THREE.Vector3(), speed: 0, vy: 0, emote: 0, until: 0 });
      }
    }
  }

  function placeSelf(x, z, towards) {
    Object.assign(body, createBody(), { x, z, grounded: true, ground: 0 });
    facing = towards;
    pitch = -0.3;
    charging = null;
  }

  function start(data, id) {
    room = data;
    myId = id;
    state = null;
    keys.clear();
    wide = false;
    ballLock = false;
    stamina = 1;
    jumpQueued = false;
    tackleReady = superReady = 0;
    net.clearHistory();
    for (const pid of [...players.keys()]) removePlayer(pid);
    sync();
    const dir = attackDir(me()?.team ?? 0, 1);
    placeSelf(0, -dir * 8, dir < 0 ? 0 : Math.PI);
    ball.set(0, FUT.ball, 0);
    focus.set(0, 0, 0);
    height = 1;
    pointer.set(-dir * 0.4, 0); // de entrada apuntas a la portería rival
    $('game').style.cursor = firstPerson() ? '' : 'crosshair';
    $('fb-banner').hidden = $('fb-toast').hidden = true;
    for (const t of [0, 1]) $(`fb-team-${t}`).textContent = TEAMS[t].name;
    const mine = me();
    if (mine) banner(`Juegas con ${TEAMS[mine.team].name}`, mine.role === 0 ? 'Eres el portero: el balón se atrapa solo en tu área' : 'Ataca la portería de enfrente', TEAMS[mine.team].color, 3200);
  }

  const active = () => {
    const mine = me();
    return !!(mine && !mine.out && !mine.spectator && state && room.phase === 'playing');
  };

  // En la tanda solo se mueven el lanzador y los porteros.
  const frozen = () => state?.half === 3 && (state.stage === 'break' || (state.set?.taker !== myId && me()?.role !== 0));

  const send = () => {
    const round = (v) => Math.round(v * 100) / 100;
    const moving = Math.hypot(body.vx, body.vz) > 1;
    net.send({ t: 'state', p: [round(body.x), round(body.y), round(body.z)], v: [round(body.vx), round(body.vz)], yaw: round(facing), a: (moving ? 1 : 0) | (body.grounded ? 0 : 2) | (body.stun > 0 ? 4 : 0) });
  };

  function shoot(power, fire = false) {
    if (!active()) return;
    const curve = ((keys.has('KeyZ') ? 1 : 0) - (keys.has('KeyX') ? 1 : 0)) * 4;
    // F levanta el balón; si no, solo los tiros fuertes se despegan del suelo.
    // En primera persona, mirar hacia arriba también lo levanta.
    const up = firstPerson() ? Math.max(0, pitch + 0.2) * 0.9 : 0;
    const loft = keys.has('KeyF') ? 0.6 : clamp(0.04 + up + Math.max(0, power - 0.55) * 0.45, 0, 0.8);
    const yawTo = aimYaw();
    if (!firstPerson()) facing = yawTo;
    send(); // la posición va por delante del disparo
    net.send({ t: 'shoot', yaw: yawTo, power, loft, curve, fire });
    players.get(myId)?.paul.kick();
    sfx.kick();
  }

  function onKey(code, down) {
    if (!down) {
      keys.delete(code);
      return;
    }
    keys.add(code);
    if (code === 'Space') jumpQueued = true;
    if (code === 'KeyC') {
      if (firstPerson()) {
        ballLock = !ballLock;
        toast(ballLock ? 'Mirando siempre al balón' : 'Mirada libre');
      } else {
        wide = !wide;
        toast(wide ? 'Cámara abierta' : 'Cámara cercana');
      }
    }
    const gesture = { Digit1: 1, Digit2: 2, Digit3: 3 }[code];
    if (gesture) {
      emote = gesture;
      emoteUntil = time + 2.2;
      net.send({ t: 'emote', e: gesture });
    }
    if (!active()) return;
    if (code === 'KeyQ') {
      const yawTo = aimYaw();
      if (!firstPerson()) facing = yawTo;
      send();
      net.send({ t: 'pass', yaw: yawTo });
    }
    if (code === 'KeyE' && time >= tackleReady && body.grounded && body.stun <= 0 && !frozen() && (state.stage === 'play' || state.stage === 'shootout') && state.holder !== myId) {
      tackleReady = time + TACKLE_COOLDOWN;
      // Hacia donde corres; parado, hacia el ratón.
      const moving = Math.hypot(body.vx, body.vz) >= 1;
      const yawTo = moving ? Math.atan2(-body.vx, -body.vz) : aimYaw();
      if (!firstPerson()) facing = yawTo;
      launch(body, -Math.sin(yawTo) * 12, 2.5, -Math.cos(yawTo) * 12, 0.5);
      send();
      net.send({ t: 'tackle', yaw: yawTo });
    }
    if (code === 'KeyR') {
      if (time < superReady) toast(`Súper tiro en ${Math.ceil(superReady - time)} s`);
      else shoot(1, true);
    }
  }

  function onEvent(e) {
    if (e.k === 'place') {
      placeSelf(e.p[0], e.p[1], e.yaw);
      return;
    }
    if (!room) return;
    const color = (team) => TEAMS[team].color;
    switch (e.k) {
      case 'whistle':
        sfx.whistle();
        banner(e.text, TEAMS[e.team].name, color(e.team), 1600);
        break;
      case 'kick': {
        const p = players.get(e.id);
        if (e.id !== myId) p?.paul.kick();
        if (e.fire) {
          sfx.smash();
          toast(`🔥 ¡Súper tiro de ${nameOf(e.id)}!`);
          if (e.id === myId) superReady = time + SUPER_COOLDOWN;
        } else sfx.pock(e.power > 20);
        if (e.header) toast(`¡Remate en el aire de ${nameOf(e.id)}!`);
        break;
      }
      case 'tackle': sfx.swish(); break;
      case 'down':
        launch(body, ...e.v, 0.8);
        sfx.hit();
        break;
      case 'post':
        sfx.table();
        sfx.thud();
        toast('¡Al palo!');
        break;
      case 'save':
        sfx.thud();
        toast(e.caught ? `🧤 La atrapa ${e.name}` : `🧤 ¡Paradón de ${e.name}!`);
        break;
      case 'goal':
        sfx.finish();
        sfx.cheer();
        stadium.celebrate();
        banner('¡GOOOL!', e.own ? `En propia puerta de ${e.name}` : `${e.name ?? TEAMS[e.team].name}${e.assist ? ` · asistencia de ${e.assist}` : ''}`, color(e.team), 4500);
        for (let i = 0; i < 5; i++) particles.burst(ball.x + (Math.random() - 0.5) * 8, 4, ball.z, [color(e.team), '#ffffff', '#ffd43b'], 70, { speed: 7, up: 7, life: 2.2, size: 0.18 });
        {
          const p = players.get(e.id);
          if (p) {
            p.emote = 3;
            p.until = time + 4.5;
            p.paul.trick(1);
          }
          if (e.id === myId) {
            emote = 3;
            emoteUntil = time + 4.5;
          }
        }
        break;
      case 'nogoal': banner('NO VALE', e.text, '#ff4763'); break;
      case 'offside':
        sfx.whistle();
        toast(`🚩 Fuera de juego de ${e.name}`);
        break;
      case 'foul':
        sfx.whistle();
        toast(e.card ? `${e.card === 'roja' ? '🟥 Roja' : '🟨 Amarilla'} para ${e.name} por falta a ${e.victim}` : `Falta de ${e.name} a ${e.victim}`);
        if (e.card) {
          card.material.color.set(e.card === 'roja' ? '#ff2b45' : '#ffd43b');
          cardUntil = time + 3;
        }
        break;
      case 'halftime':
        sfx.whistle();
        banner('DESCANSO', `${e.score[0]} - ${e.score[1]} · cambio de campo`, '#ffffff', 5500);
        break;
      case 'shootout':
        sfx.whistle();
        banner('EMPATE', 'Se decide en los penaltis', '#ffd43b', 4500);
        break;
      case 'penaltyshot':
        if (e.scored) sfx.cheer();
        else sfx.fall();
        banner(e.scored ? '¡DENTRO!' : '¡FALLADO!', TEAMS[e.team].name, color(e.team), 1800);
        break;
      case 'fulltime':
        sfx.whistle();
        break;
    }
  }

  function movement(dt) {
    const paused = !$('pause').hidden;
    let mz = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
    let mx = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    if (paused || frozen()) mx = mz = 0;
    if (!firstPerson()) {
      if (charging !== null) facing = aimYaw();
      else if ((mx || mz) && body.stun <= 0) facing = Math.atan2(mz, mx);
    }
    const wants = (keys.has('ShiftLeft') || keys.has('ShiftRight')) && (mx || mz);
    const sprint = wants && stamina > 0.02;
    stamina = clamp(stamina + (sprint ? -dt / 6 : dt / 8), 0, 1);
    accumulator = Math.min(accumulator + dt, 0.1);
    while (accumulator >= PHYS.step) {
      accumulator -= PHYS.step;
      stepBody(body, { mx, mz, yaw: firstPerson() ? facing : VIEW, sprint, jumpPressed: jumpQueued && !paused, jumpHeld: keys.has('Space'), weight: me().look.weight }, world, time, PHYS.step, []);
      jumpQueued = false;
    }
    body.x = clamp(body.x, -FUT.halfW - FUT.margin, FUT.halfW + FUT.margin);
    body.z = clamp(body.z, -FUT.halfL - FUT.margin, FUT.halfL + FUT.margin);
    const set = state.stage === 'set' ? state.set : null;
    if (set && set.team !== me().team && !(set.type === 'penalty' && me().role === 0)) {
      const dx = body.x - set.x, dz = body.z - set.z;
      const d = Math.hypot(dx, dz) || 0.001;
      if (d < set.dist) {
        body.x = set.x + (dx / d) * set.dist;
        body.z = set.z + (dz / d) * set.dist;
      }
    }
    // Los Pauls son sólidos.
    for (const [id, p] of players) {
      if (id === myId || !p.paul.group.visible) continue;
      const dx = body.x - p.paul.group.position.x, dz = body.z - p.paul.group.position.z;
      const d = Math.hypot(dx, dz);
      if (d >= PHYS.radius * 2 || d < 0.001) continue;
      body.x += (dx / d) * (PHYS.radius * 2 - d) * 0.5;
      body.z += (dz / d) * (PHYS.radius * 2 - d) * 0.5;
    }
  }

  function updatePlayers(dt) {
    for (const p of room.players) {
      const view = players.get(p.id);
      if (!view) continue;
      const own = p.id === myId;
      const s = p.out || p.spectator ? null : own ? { x: body.x, y: body.y, z: body.z, yaw: facing, anim: (body.grounded ? 0 : 2) | (body.stun > 0 ? 4 : 0) } : net.sample(p.id);
      view.paul.group.visible = view.ring.visible = !!s;
      if (!s) continue;
      const speed = Math.hypot(s.x - view.last.x, s.z - view.last.z) / Math.max(dt, 0.001);
      view.speed += (Math.min(14, speed) - view.speed) * Math.min(1, dt * 10);
      view.vy = clamp((s.y - view.last.y) / Math.max(dt, 0.001), -10, 10);
      view.last.set(s.x, s.y, s.z);
      view.paul.group.position.set(s.x, s.y, s.z);
      // Tu propio Paul no se dibuja cuando miras por sus ojos.
      if (own && firstPerson()) view.paul.group.visible = view.ring.visible = false;
      view.paul.group.rotation.y = s.yaw;
      view.ring.position.set(s.x, 0.025, s.z);
      if (time > view.until) view.emote = 0;
      view.paul.update(dt, { speed: view.speed, grounded: !(s.anim & 2), vy: view.vy, emote: own ? emote : view.emote, tumbling: !!(s.anim & 4) });
    }
  }

  function updateBall(dt) {
    const s = net.sample('ball');
    if (s) ball.set(s.x, s.y, s.z);
    ballMesh.position.copy(ball);
    const dx = ball.x - lastBall.x, dz = ball.z - lastBall.z;
    const moved = Math.hypot(dx, dz);
    if (moved > 1e-4 && moved < 3) ballMesh.rotateOnWorldAxis(new THREE.Vector3(dz / moved, 0, -dx / moved), moved / FUT.ball);
    lastBall.copy(ball);
    ballShadow.position.set(ball.x, 0.02, ball.z);
    ballRing.position.set(ball.x, 0.03, ball.z);
    ballRing.scale.setScalar(1 + Math.sin(time * 6) * 0.08);
    if (state?.fire) particles.burst(ball.x, ball.y, ball.z, ['#ff4a1a', '#ffb02e', '#ffe66d'], 6, { speed: 1.5, up: 1, gravity: -2, size: 0.2, life: 0.35 });

    // El árbitro sigue la jugada desde un lado.
    const g = referee.group;
    const tx = clamp(ball.x + (ball.x > 0 ? -6 : 6), -FUT.halfW, FUT.halfW);
    const tz = clamp(ball.z + 4, -FUT.halfL, FUT.halfL);
    const rx = tx - g.position.x, rz = tz - g.position.z;
    const d = Math.hypot(rx, rz);
    const step = Math.min(d, dt * 7);
    if (d > 0.5) {
      g.position.x += (rx / d) * step;
      g.position.z += (rz / d) * step;
    }
    g.rotation.y = Math.atan2(g.position.x - ball.x, g.position.z - ball.z);
    card.visible = time < cardUntil;
    referee.update(dt, { speed: d > 0.5 ? 6 : 0, emote: card.visible ? 1 : 0 });
  }

  function lens(fov, dt) {
    camera.fov += (fov - camera.fov) * Math.min(1, dt * 10);
    camera.updateProjectionMatrix();
  }

  // Primera persona: los ojos de tu Paul. Expulsado o de espectador, vista de televisión.
  function updateCamera(dt) {
    if (firstPerson() && active()) {
      if (ballLock) {
        const dx = ball.x - body.x, dz = ball.z - body.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.3) {
          const turn = Math.atan2(-dx, -dz) - facing;
          facing += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt * 9);
          pitch += (clamp(Math.atan2(ball.y - body.y - 1.65, d), -0.75, 0.45) - pitch) * Math.min(1, dt * 7);
        }
      }
      lens(settings.fov, dt);
      camera.position.set(body.x, body.y + 1.65, body.z);
      camera.rotation.set(pitch, facing, 0, 'YXZ');
      camera.updateMatrixWorld();
      focus.set(body.x, 0, body.z);
      return;
    }
    lens(40, dt);
    let fx = ball.x;
    let fz = ball.z;
    let apart = 0;
    if (active()) {
      apart = Math.hypot(ball.x - body.x, ball.z - body.z);
      const mine = clamp(0.3 + (apart - 16) / 80, 0.3, 0.5);
      fx += (body.x - ball.x) * mine;
      fz += (body.z - ball.z) * mine;
    }
    const zoom = clamp(1 + (apart - 16) / 45, 1, 1.45) * (wide ? 1.3 : 1) * Math.max(1, 1.6 / camera.aspect);
    const k = Math.min(1, dt * 4);
    focus.x += (clamp(fx * 0.7, -7, 9) - focus.x) * k;
    focus.z += (clamp(fz, -FUT.halfL + 13, FUT.halfL - 13) - focus.z) * k;
    height += (zoom - height) * Math.min(1, dt * 3);
    camera.position.set(focus.x + 21 * height, 20 * height, focus.z);
    camera.lookAt(focus.x - 1.5, 0, focus.z);
    camera.updateMatrixWorld();
  }

  // Dirección del balón (o tuya, si está lejos) hacia el ratón.
  const origin = () => (Math.hypot(ball.x - body.x, ball.z - body.z) < 4 ? ball : body);
  const aimYaw = () => {
    const from = origin();
    if (firstPerson()) aim.set(body.x - Math.sin(facing) * 20, 0, body.z - Math.cos(facing) * 20);
    return Math.atan2(from.x - aim.x, from.z - aim.z);
  };

  // El mismo criterio que usa la sala para elegir a quién va el pase.
  function receiver(yawTo) {
    const fx = -Math.sin(yawTo), fz = -Math.cos(yawTo);
    let best = null;
    let score = 0.55;
    for (const m of room.players) {
      const view = players.get(m.id);
      if (m.id === myId || m.team !== me().team || !view?.paul.group.visible) continue;
      const dx = view.paul.group.position.x - ball.x, dz = view.paul.group.position.z - ball.z;
      const d = Math.hypot(dx, dz);
      if (d < 2 || d > 34) continue;
      const dot = (dx * fx + dz * fz) / d;
      if (dot > score) {
        score = dot;
        best = view.paul.group.position;
      }
    }
    return best;
  }

  function updateAim() {
    if (!firstPerson()) {
      raycaster.setFromCamera(pointer, camera);
      if (raycaster.ray.intersectPlane(ground, hitPoint)) aim.copy(hitPoint);
    }
    const playing = active();
    reticle.visible = marker.visible = playing && !firstPerson();
    const withBall = playing && (state.holder === myId || state.set?.taker === myId || Math.hypot(ball.x - body.x, ball.z - body.z) < 2.6);
    aimLine.visible = withBall;
    passRing.visible = false;
    if (!playing) return;
    reticle.position.set(aim.x, 0.05, aim.z);
    marker.position.set(body.x, body.y + 2.7 + Math.sin(time * 5) * 0.12, body.z);
    if (!withBall) return;
    const yawTo = aimYaw();
    const power = charging === null ? 0 : clamp((time - charging) / CHARGE, 0, 1);
    const length = charging === null ? 3.5 : 3 + power * 11;
    aimLine.position.set(ball.x - Math.sin(yawTo) * length / 2, 0.06, ball.z - Math.cos(yawTo) * length / 2);
    aimLine.rotation.y = yawTo;
    aimLine.scale.set(1, 1, length);
    aimLine.material.color.setHSL(0.15 * (1 - power), 1, charging === null ? 1 : 0.55);
    const to = receiver(yawTo);
    if (to) {
      passRing.visible = true;
      passRing.position.set(to.x, 0.045, to.z);
      passRing.scale.setScalar(1 + Math.sin(time * 8) * 0.1);
    }
  }

  // En primera persona: mira en el centro y flecha hacia el balón si no lo ves.
  function guides() {
    const own = firstPerson() && active();
    $('fb-cross').hidden = !own;
    const arrow = $('fb-arrow');
    arrow.hidden = true;
    if (!own) return;
    seen.copy(ball).applyMatrix4(camera.matrixWorldInverse);
    const behind = seen.z > 0;
    const { x: cx, y: cy } = seen;
    seen.copy(ball).project(camera);
    if (!behind && Math.abs(seen.x) < 0.95 && Math.abs(seen.y) < 0.95) return;
    // Detrás de ti, la flecha apunta siempre hacia un lado para saber por dónde girar.
    const angle = behind ? Math.atan2(-Math.abs(cy) * 0.3, cx || 1) : Math.atan2(cy, cx);
    arrow.hidden = false;
    arrow.style.left = `${50 + Math.cos(angle) * 40}%`;
    arrow.style.top = `${50 - Math.sin(angle) * 24}%`;
    arrow.querySelector('i').style.transform = `rotate(${-angle}rad)`;
  }

  function radar() {
    const canvas = $('fb-radar');
    const ctx = canvas.getContext('2d');
    const k = (canvas.width - 12) / (FUT.halfL * 2);
    // Igual de orientado que la pantalla.
    const X = (z) => canvas.width / 2 - z * k;
    const Y = (x) => canvas.height / 2 + x * k;
    const dot = (x, z, r, color) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(X(z), Y(x), r, 0, Math.PI * 2);
      ctx.fill();
    };
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = 'rgba(30,110,50,0.75)';
    ctx.fillRect(6, 6, canvas.width - 12, canvas.height - 12);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1;
    ctx.strokeRect(6, Y(-FUT.halfW), canvas.width - 12, FUT.halfW * 2 * k);
    ctx.beginPath();
    ctx.moveTo(canvas.width / 2, 6);
    ctx.lineTo(canvas.width / 2, canvas.height - 6);
    ctx.stroke();
    for (const p of room.players) {
      const v = players.get(p.id);
      // Tu punto sale también en primera persona, aunque tu Paul no se dibuje.
      if (!v || (!v.paul.group.visible && !(p.id === myId && active()))) continue;
      const at = v.paul.group.position;
      if (p.id === myId) dot(at.x, at.z, 5.5, '#fff27a');
      dot(at.x, at.z, 3.8, TEAMS[p.team].color);
    }
    dot(ball.x, ball.z, 3.4, '#ffffff');
    if (firstPerson() && active()) {
      // Hacia dónde miras.
      ctx.strokeStyle = '#fff27a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(X(body.z), Y(body.x));
      ctx.lineTo(X(body.z - Math.cos(facing) * 7), Y(body.x - Math.sin(facing) * 7));
      ctx.stroke();
    }
  }

  function hud() {
    $('fb-score-0').textContent = state.score[0];
    $('fb-score-1').textContent = state.score[1];
    const s = Math.ceil(state.left);
    $('fb-clock').textContent = state.half === 3 ? 'PEN' : s >= 0 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `+${-s}`;
    $('fb-part').textContent = PARTS[state.half];
    $('fb-shots').hidden = !state.shots;
    if (state.shots) $('fb-shots').textContent = state.shots.map((list, t) => `${TEAMS[t].name}: ${list.map((ok) => (ok ? '⚽' : '✖')).join(' ') || '—'}`).join('   ');
    const mine = me();
    let hint = '';
    if (mine?.out) hint = '🟥 Expulsado: miras el resto del partido';
    else if (state.holder === myId) hint = 'Tienes el balón: clic para sacar';
    else if (state.stage === 'set' && state.set.taker === myId) hint = state.set.type === 'throw' ? 'Saca de banda: acércate y haz clic' : 'Sacas tú: acércate al balón y haz clic';
    else if (state.half === 3 && state.set?.taker === myId) hint = 'Tu penalti: apunta y haz clic';
    $('fb-hint').textContent = hint;
    $('fb-hint').hidden = !hint;
    $('fb-stamina').style.width = `${stamina * 100}%`;
    $('fb-charge').hidden = charging === null;
    if (charging !== null) $('fb-power').style.width = `${clamp((time - charging) / CHARGE, 0, 1) * 100}%`;
    for (const [id, ready] of [['fb-tackle', tackleReady], ['fb-super', superReady]]) {
      const left = ready - time;
      $(id).classList.toggle('ready', left <= 0);
      $(id).querySelector('small').textContent = left > 0 ? `${Math.ceil(left)} s` : 'Listo';
    }
    $('fb-tackle').querySelector('em').textContent = mine?.role === 0 ? 'Estirada' : 'Barrida';
    radar();
  }

  return {
    scene,
    camera,
    start,
    onRoom(data) {
      room = data;
      sync();
    },
    onState(next) {
      // El turbo del súper tiro arranca recargando.
      if (!state && next) superReady = time + 8;
      state = next;
    },
    onEvent,
    onEmote(id, e) {
      const p = players.get(id);
      if (p && id !== myId) {
        p.emote = e;
        p.until = time + 2.5;
      }
    },
    onKey,
    mouseDown(button) {
      if (!$('pause').hidden) return;
      if (button === 2) onKey('KeyQ', true);
      else if (button === 0 && active()) charging = time;
    },
    mouseUp(button) {
      if (button === 2) keys.delete('KeyQ');
      if (button !== 0 || charging === null) return;
      const power = clamp((time - charging) / CHARGE, 0.15, 1);
      charging = null;
      shoot(power);
    },
    get firstPerson() {
      return firstPerson();
    },
    // Cambia entre primera persona y televisión.
    toggleView() {
      settings.futTv = !settings.futTv;
      charging = null;
      ballLock = false;
      pitch = -0.3;
      $('game').style.cursor = firstPerson() ? '' : 'crosshair';
      toast(firstPerson() ? 'Primera persona' : 'Cámara de televisión');
    },
    onMouse(dx, dy) {
      const k = 0.0022 * settings.sensitivity;
      facing -= dx * k;
      pitch = clamp(pitch - dy * k, -1.2, 0.7);
      if (dx || dy) ballLock = false;
    },
    onPointer(x, y) {
      pointer.set((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2);
    },
    update(dt) {
      if (!room) return;
      time += dt;
      if (time > emoteUntil) emote = 0;
      if (active()) movement(dt);
      updateBall(dt);
      updatePlayers(dt);
      updateCamera(dt);
      updateAim();
      guides();
      zone.visible = state?.stage === 'set' && !!state.set;
      if (zone.visible) {
        zone.position.set(state.set.x, 0.04, state.set.z);
        zone.scale.setScalar(state.set.dist);
      }
      stadium.update(dt);
      particles.update(dt);
      sky.update(dt, focus);

      const countdown = (room.startAt - net.serverNow()) / 1000;
      $('fb-count').hidden = !(room.phase === 'countdown' && countdown > 0);
      if (!$('fb-count').hidden) $('fb-count').textContent = String(Math.ceil(countdown));

      sendIn -= dt;
      if (sendIn <= 0 && state && !me()?.out) {
        sendIn = 0.05;
        send();
      }
      if (state) hud();
    },
    releaseKeys() {
      keys.clear();
      charging = null;
    },
    stop() {
      keys.clear();
      charging = null;
      room = null;
      state = null;
      $('game').style.cursor = '';
    },
    resize() {
      camera.aspect = innerWidth / innerHeight;
      camera.updateProjectionMatrix();
    },
    debug: () => ({ body, state, players: players.size, ball, aim, camera: camera.position }),
  };
}
