// La partida: controles en primera persona, física, otros jugadores y modo espectador.
import * as THREE from 'three';
import { PHYS } from '/shared/constants.js';
import { generateCourse, platformPose, startOffset } from '/shared/course.js';
import { generateArena } from '/shared/arena.js';
import { createBody, createWorld, spawnOn, stepBody, launch, isDiving, disarm, strikeVelocity } from '/shared/physics.js';
import { createPaul, createArm, createLeg, makeLabel } from './paul.js';
import { createSky } from './sky.js';
import { createCourseView } from './world.js';
import { createArenaView } from './arena.js';
import { TRICKS, TRICK_SECONDS, LAND_RATE, randomTrick, trickAngles } from '/shared/tricks.js';
import { setArena, arenaSpawn, SHRINK_AFTER } from '/shared/arena.js';
import { createParticles, createLandingMarker } from './effects.js';
import { sfx, setWind } from './audio.js';
import { POWERS, powerTargets } from '/shared/powers.js';

const LOOK_DOWN = -1.42; // mirada en la caída libre

export function createGame({ net, ui, settings }) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(78, innerWidth / innerHeight, 0.05, 1500);
  camera.rotation.order = 'YXZ';
  const sky = createSky(scene);
  const particles = createParticles();
  const marker = createLandingMarker();
  scene.add(particles.mesh, marker.group);

  // Manos en primera persona: se dibujan aparte para no atravesar el escenario.
  const viewScene = new THREE.Scene();
  const viewCamera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.01, 5);
  viewScene.add(new THREE.HemisphereLight('#ffffff', '#8d7bb0', 1.8));
  const viewSun = new THREE.DirectionalLight('#fff0d4', 1.5);
  viewSun.position.set(1, 2, 1);
  viewScene.add(viewSun);
  let hands = [];
  let kickLeg = null;
  let kickTime = 9;
  const trick = { kind: 0, time: 9, count: 0, combo: 0 };
  let roll = 0;
  let diving = false;
  let myLook = null;

  let course = null;
  let world = null;
  let view = null;
  let seed = null;
  let self = null; // cuerpo visible propio (sin cabeza)
  const remotes = new Map();
  const body = createBody();
  const keys = new Set();
  let yaw = 0;
  let pitch = 0;
  let room = null;
  let myId = null;
  let status = 'out'; // 'run' | 'falling' | 'done' | 'out' | 'watch'
  let checkpoint = 0;
  let progress = 0;
  let jumpQueued = false;
  let accumulator = 0;
  let sendIn = 0;
  let fallTimer = 0;
  let spectateIndex = 0;
  let spectateId = null;
  let shake = 0;
  let dip = 0;
  let bob = 0;
  let stepSide = 0;
  let myEmote = 0;
  let emoteUntil = 0;
  let countdownShown = null;
  const focus = new THREE.Vector3();
  const readyAt = {}; // recarga de cada poder (segundos de partida)
  const effects = []; // ondas y rayos que se desvanecen
  const iceGeometry = new THREE.BoxGeometry(1.15, 2.1, 1.15);
  const iceMaterial = new THREE.MeshStandardMaterial({ color: '#bdefff', emissive: '#4fb8e8', emissiveIntensity: 0.45, transparent: true, opacity: 0.45, roughness: 0.15, depthWrite: false });

  function addEffect(mesh, life, step) {
    scene.add(mesh);
    effects.push({ mesh, life, max: life, step });
  }

  function updateEffects(dt) {
    for (let i = effects.length - 1; i >= 0; i--) {
      const e = effects[i];
      e.life -= dt;
      const k = Math.max(0, e.life / e.max);
      e.mesh.material.opacity = k;
      e.step?.(e.mesh, 1 - k);
      if (e.life > 0) continue;
      scene.remove(e.mesh);
      e.mesh.geometry.dispose();
      e.mesh.material.dispose();
      effects.splice(i, 1);
    }
  }

  const glow = (color) => new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const rivals = () => room.players.filter((p) => p.id !== myId && !p.spectator && !p.eliminated && p.finishedAt === null && (war() || p.progress > 0) && remotes.get(p.id)?.paul.group.visible)
    .map((p) => ({ id: p.id, name: p.name, pos: remotes.get(p.id).paul.group.position.toArray() }));

  function powerState(t) {
    const list = status === 'run' && (war() ? t > 3 : progress > 0) ? rivals() : [];
    return Object.entries(POWERS).map(([id, power]) => ({
      id,
      left: Math.max(0, (readyAt[id] ?? 0) - t),
      cooldown: power.cooldown,
      target: list.length ? powerTargets(id, [body.x, body.y, body.z], yaw, list, course.freefall ? 3 : 1)[0]?.name ?? null : null,
    }));
  }

  function usePower(id) {
    const t = elapsed();
    if (status !== 'run' || t < 0 || body.frozen > 0 || t < (readyAt[id] ?? 0)) return;
    readyAt[id] = t + POWERS[id].cooldown;
    // La posición y la mira van por delante para que el servidor apunte bien.
    net.send({ t: 'state', p: [body.x, body.y, body.z], yaw, a: body.grounded ? 0 : 2 });
    net.send({ t: 'power', k: id });
  }

  const me = () => room?.players.find((p) => p.id === myId);
  const elapsed = () => (net.serverNow() - room.startAt) / 1000;

  const war = () => course?.level === 'guerra';
  let shrinking = false;

  function buildCourse(nextSeed, level, arena) {
    if (view) {
      scene.remove(view.root);
      view.dispose();
    }
    seed = nextSeed;
    course = level === 'guerra' ? generateArena(seed, arena) : generateCourse(seed, level);
    world = createWorld(course);
    view = level === 'guerra' ? createArenaView(course) : createCourseView(course);
    scene.add(view.root);
  }

  function removeRemote(id) {
    const r = remotes.get(id);
    if (!r) return;
    scene.remove(r.paul.group);
    r.paul.dispose();
    r.label.userData.dispose();
    remotes.delete(id);
  }

  function startRound(data, id) {
    room = data;
    myId = id;
    if (seed !== data.seed || course?.level !== data.level || course?.arena !== data.arena || !view) buildCourse(data.seed, data.level, data.arena);
    else world.crumble.clear();
    for (const rid of [...remotes.keys()]) removeRemote(rid);
    net.clearHistory();
    const mine = me();
    status = mine.spectator ? 'watch' : mine.eliminated ? 'out' : mine.finishedAt !== null ? 'done' : 'run';
    checkpoint = mine.checkpoint;
    progress = mine.progress;
    yaw = 0;
    pitch = -0.08;
    keys.clear();
    jumpQueued = false;
    countdownShown = null;
    shrinking = false;
    for (const id of Object.keys(readyAt)) delete readyAt[id];
    shake = dip = 0;
    respawn(true);

    if (self) {
      scene.remove(self.group);
      self.dispose();
    }
    myLook = mine.look;
    kickTime = 9;
    Object.assign(trick, { kind: 0, time: 9, combo: 0 });
    diving = false;
    self = createPaul(mine.look);
    self.head.visible = false;
    for (const arm of self.arms) arm.visible = false;
    scene.add(self.group);
    for (const hand of hands) viewScene.remove(hand);
    hands = [-1, 1].map((s) => {
      const arm = createArm(mine.look, s);
      arm.userData.elbow.rotation.x = 0.75;
      viewScene.add(arm);
      return arm;
    });
    if (kickLeg) viewScene.remove(kickLeg);
    kickLeg = createLeg(mine.look);
    kickLeg.visible = false;
    viewScene.add(kickLeg);
  }

  function respawn(initial = false) {
    const mine = me();
    const slot = mine?.slot ?? 0;
    const t = elapsed();
    if (war()) {
      setArena(course, t);
      const spot = arenaSpawn(course, slot, course.arena, t);
      Object.assign(body, createBody(), { x: spot.x, z: spot.z, grounded: true, ground: 0 });
      yaw = spot.yaw;
    } else if (initial && checkpoint === 0) {
      const { side, back } = startOffset(slot);
      spawnOn(body, course, 0, side, t);
      body.z += back;
    } else {
      spawnOn(body, course, checkpoint, ((slot % 5) - 2) * 0.7, t);
      const p = course.platforms[checkpoint];
      yaw = p.yaw;
    }
    // Al reaparecer en pleno aire se mira hacia abajo.
    pitch = !war() && course.platforms[checkpoint].type === 'gate' ? LOOK_DOWN : -0.08;
  }

  function onRoom(data) {
    room = data;
    const ids = new Set(data.players.map((p) => p.id));
    for (const id of [...remotes.keys()]) if (!ids.has(id)) removeRemote(id);
    const mine = me();
    if (!mine || !view) return;
    for (const i of course.checkpoints) if (i <= mine.checkpoint && i > 0) view.reachCheckpoint(i);
    checkpoint = Math.max(checkpoint, mine.checkpoint);
    if (mine.finishedAt !== null && status === 'run') status = 'done';
  }

  function onFalls(msg) {
    checkpoint = msg.checkpoint;
    const left = room.maxFalls - msg.falls;
    if (left <= 0) {
      status = 'out';
      sfx.eliminated();
      ui.banner('ELIMINADO', `Te caíste ${room.maxFalls} veces. Ahora puedes mirar a los demás.`, 'out', 3500);
    } else if (status === 'falling') {
      status = 'run';
      respawn();
      ui.toast(left === 1 ? '¡Cuidado! Te queda 1 vida' : `Te quedan ${left} vidas`, 'fall');
    }
  }

  function handleEvents(events) {
    for (const e of events) {
      switch (e.type) {
        case 'jump': sfx.jump(); break;
        case 'djump':
          sfx.djump();
          particles.burst(body.x, body.y + 0.1, body.z, ['#ffffff', '#bfe9ff'], 14, { speed: 3, up: 0.5, gravity: 2, size: 0.11, life: 0.45 });
          break;
        case 'land':
          if (e.impact > 4) {
            sfx.land(e.impact);
            dip = Math.min(0.22, e.impact * 0.012);
            particles.burst(body.x, body.y + 0.05, body.z, ['#ffffff', '#f1e4cf'], 12, { speed: 2.6, up: 1, size: 0.1, life: 0.4 });
          }
          break;
        case 'bounce':
          sfx.bounce();
          view.bounce(e.index);
          particles.burst(body.x, body.y, body.z, ['#ffd43b', '#ff5a6e', '#ffffff'], 24, { speed: 4, up: 5 });
          break;
        case 'boost': sfx.boost(); break;
        case 'ring':
          sfx.checkpoint();
          particles.burst(body.x, body.y, body.z, ['#ffd43b', '#ffffff'], 30, { speed: 6, up: 2, gravity: 2 });
          ui.toast('¡ARO! Turbo', '');
          break;
        case 'crumble': sfx.crumble(); ui.toast('¡Se derrumba! ¡Corre!', 'fall'); break;
        case 'hit': sfx.hit(); shake = 0.45; break;
        case 'platform': {
          if (war()) break;
          const i = e.index;
          if (i > progress && i - progress <= 3) {
            progress = i;
            net.send({ t: 'progress', i, p: [body.x, body.y, body.z] });
            if (course.checkpoints.includes(i) && view.reachCheckpoint(i)) {
              checkpoint = i;
              sfx.checkpoint();
              ui.banner(`CONTROL ${course.checkpoints.indexOf(i)}`, ui.sectionName(course.platforms[i + 1].section), 'ok', 1800);
              particles.burst(body.x, body.y + 1.5, body.z, ['#43e06f', '#ffffff', '#ffd43b'], 60, { speed: 4, up: 5, life: 1.3 });
            }
            if (i === course.finishIndex) {
              status = 'done';
              myEmote = 3;
              emoteUntil = Infinity;
              sfx.finish();
              ui.banner('META', 'Recorrido completado', 'ok', 4000);
              particles.burst(body.x, body.y + 3, body.z, ['#ff5a6e', '#ffd43b', '#43d17a', '#4a7dff', '#ff6fc4'], 220, { speed: 7, up: 8, life: 2.4, size: 0.16 });
            }
          }
          break;
        }
        case 'fall':
          status = 'falling';
          fallTimer = 0;
          sfx.fall();
          ui.flash();
          net.send({ t: 'fall' });
          if (e.why) ui.toast(e.why === 'mine' ? '¡Tocaste una mina!' : '¡Te estrellaste contra el muro!', 'fall');
          return;
      }
    }
  }

  function physics(dt, t) {
    if (status !== 'run') return;
    accumulator = Math.min(accumulator + dt, 0.1);
    const typing = !ui.isLocked();
    const forward = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
    const strafe = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    while (accumulator >= PHYS.step && status === 'run') {
      accumulator -= PHYS.step;
      const events = [];
      stepBody(body, {
        mx: typing ? 0 : strafe,
        mz: typing ? 0 : forward,
        yaw,
        sprint: keys.has('ShiftLeft') || keys.has('ShiftRight'),
        jumpPressed: jumpQueued,
        jumpHeld: keys.has('Space'),
        weight: myLook.weight,
      }, world, t - accumulator, PHYS.step, events);
      jumpQueued = false;
      handleEvents(events);
    }
  }

  function updateRemotes(dt) {
    for (const p of room.players) {
      if (p.id === myId || p.spectator) continue;
      const s = p.eliminated ? null : net.sample(p.id);
      let r = remotes.get(p.id);
      if (!s && !(p.finishedAt !== null && r)) {
        if (r) r.paul.group.visible = false;
        continue;
      }
      if (!r) {
        const paul = createPaul(p.look);
        const label = makeLabel(p.name);
        label.position.y = 2.15;
        paul.group.add(label);
        const ice = new THREE.Mesh(iceGeometry, iceMaterial);
        ice.position.y = 1.02;
        ice.visible = false;
        paul.group.add(ice);
        scene.add(paul.group);
        r = { paul, label, ice, speed: 0, last: new THREE.Vector3(s.x, s.y, s.z), vy: 0, emote: 0, until: 0 };
        remotes.set(p.id, r);
      }
      r.paul.group.visible = true;
      r.ice.visible = p.finishedAt === null && !!(s.anim & 8);
      if (p.finishedAt !== null) {
        r.paul.update(dt, { emote: 3 });
        continue;
      }
      const speed = Math.hypot(s.x - r.last.x, s.z - r.last.z) / Math.max(dt, 0.001);
      r.speed += (Math.min(14, speed) - r.speed) * Math.min(1, dt * 10);
      r.vy = (s.y - r.last.y) / Math.max(dt, 0.001);
      r.last.set(s.x, s.y, s.z);
      r.paul.group.position.set(s.x, s.y, s.z);
      r.paul.group.rotation.y = s.yaw;
      if (performance.now() > r.until) r.emote = 0;
      const code = s.anim >> 4;
      if (code && code !== r.trick) {
        r.trick = code;
        r.paul.trick(code & 7);
      }
      r.paul.update(r.ice.visible ? 0 : dt, { speed: r.speed, grounded: !(s.anim & 2), vy: r.vy, emote: r.emote, tumbling: !!(s.anim & 4) });
    }
  }

  // Los Pauls son sólidos: quien pesa menos se aparta más.
  function collide() {
    if (status !== 'run') return;
    for (const p of room.players) {
      const r = remotes.get(p.id);
      if (!r?.paul.group.visible || p.finishedAt !== null) continue;
      const at = r.paul.group.position;
      const dx = body.x - at.x;
      const dz = body.z - at.z;
      const dist = Math.hypot(dx, dz);
      const min = PHYS.radius * 2;
      if (dist >= min || dist < 0.001 || Math.abs(body.y - at.y) > 1.6) continue;
      const share = (p.look.weight / (p.look.weight + myLook.weight)) * (min - dist);
      body.x += (dx / dist) * share;
      body.z += (dz / dist) * share;
    }
  }

  function freefallHint() {
    const now = status === 'run' && isDiving(body, course) && (!!course.freefall || body.vy < -4);
    if (now && !diving) {
      ui.toast(course.freefall ? 'CAÍDA LIBRE · pasa por los aros, evita lo rojo · Shift para picar' : 'CAÍDA LIBRE · WASD para dirigirte · Shift para picar', '');
      if (course.freefall) pitch = LOOK_DOWN;
    }
    diving = now;
  }

  function watchables() {
    return room.players.filter((p) => p.id !== myId && !p.spectator && !p.eliminated && p.finishedAt === null && remotes.has(p.id));
  }

  function spectatorCamera(dt, t) {
    const list = watchables();
    let target;
    if (list.length) {
      const p = list[((spectateIndex % list.length) + list.length) % list.length];
      spectateId = p.id;
      const g = remotes.get(p.id).paul.group;
      target = { pos: g.position, yaw: g.rotation.y, name: p.name };
    } else {
      spectateId = null;
      const p = course.platforms[Math.max(checkpoint, progress)] ?? course.platforms[0];
      const pose = platformPose(p, t);
      target = { pos: new THREE.Vector3(pose.x, pose.y, pose.z), yaw: t * 0.25, name: null };
    }
    const distance = list.length ? 5 : 11;
    const goal = new THREE.Vector3(
      target.pos.x + Math.sin(target.yaw) * distance,
      target.pos.y + distance * 0.55,
      target.pos.z + Math.cos(target.yaw) * distance,
    );
    if (camera.position.distanceTo(goal) > 30) camera.position.copy(goal);
    else camera.position.lerp(goal, Math.min(1, dt * 5));
    camera.lookAt(target.pos.x, target.pos.y + 1, target.pos.z);
    ui.spectating(target.name);
    focus.copy(target.pos);
  }

  function doTrick() {
    if (status !== 'run' || body.grounded || body.stun > 0 || body.frozen > 0 || trick.time < TRICK_SECONDS) return;
    trick.kind = randomTrick(trick.kind);
    trick.time = 0;
    trick.count++;
    trick.combo++;
    self.trick(trick.kind);
    sfx.emote();
    ui.toast(trick.combo > 1 ? `${TRICKS[trick.kind]} x${trick.combo}` : TRICKS[trick.kind], '');
  }

  // Truco en marcha, para enviarlo: cuál es y un bit que alterna para distinguir dos seguidos.
  const trickBits = () => (trick.kind && trick.time < TRICK_SECONDS ? (trick.kind << 4) | ((trick.count & 1) << 7) : 0);

  function firstPersonCamera(dt) {
    const speed = Math.hypot(body.vx, body.vz);
    const running = body.grounded && speed > 1;
    if (running) {
      bob += dt * speed * 1.55;
      const side = Math.floor(bob / Math.PI);
      if (side !== stepSide) {
        stepSide = side;
        sfx.step();
      }
    }
    dip *= Math.exp(-dt * 9);
    shake *= Math.exp(-dt * 6);
    const bobY = running ? Math.abs(Math.sin(bob)) * 0.045 : 0;
    camera.position.set(
      body.x + (Math.random() - 0.5) * shake * 0.3,
      body.y + PHYS.eyeHeight + bobY - dip + (Math.random() - 0.5) * shake * 0.3,
      body.z,
    );
    const lean = (keys.has('KeyA') ? 0.012 : 0) - (keys.has('KeyD') ? 0.012 : 0);
    // La inclinación al moverse se suaviza aparte para que no la altere el giro de un truco.
    roll += (lean - roll) * Math.min(1, dt * 8);
    const turn = !settings.third && trick.kind && trick.time < TRICK_SECONDS ? trickAngles(trick.kind, trick.time) : { pitch: 0, roll: 0, yaw: 0 };
    camera.rotation.set(pitch + turn.pitch, yaw + turn.yaw, roll + turn.roll);

    const fov = settings.fov + (body.boost > 0 ? 16 : speed > 7 ? 8 : 0) + (body.vy < -14 ? 8 : 0);
    camera.fov += (fov - camera.fov) * Math.min(1, dt * 7);
    camera.updateProjectionMatrix();

    // Tercera persona: la cámara se aleja por detrás y gira con el ratón.
    if (settings.third) {
      const back = 4.6 * Math.cos(pitch);
      camera.position.set(
        body.x + Math.sin(yaw) * back,
        Math.max(body.y + 0.4, body.y + 2.3 - Math.sin(pitch) * 4.6),
        body.z + Math.cos(yaw) * back,
      );
    }

    // Brazos.
    hands.forEach((arm, i) => {
      const s = i ? 1 : -1;
      const swing = running ? Math.sin(bob) * s * 0.06 : 0;
      const lift = body.grounded ? 0 : Math.max(-0.06, Math.min(0.12, body.vy * 0.012));
      const x = s * Math.min(0.42, 0.22 * viewCamera.aspect);
      arm.position.set(x, -0.2 + lift + bobY * 0.5 - dip * 0.4, 0.02);
      arm.rotation.set(1.1 + swing * 4, 0, s * 0.04);
      if (diving) {
        // Brazos abiertos en caída libre.
        arm.position.set(x * 1.35, -0.1 + Math.sin(performance.now() / 60 + i * 2) * 0.012, -0.05);
        arm.rotation.set(1.25, 0, s * 0.55);
      }
      if (myEmote === 1 && s === 1) arm.rotation.set(1.9, 0, -0.2 + Math.sin(performance.now() / 90) * 0.35);
      if (myEmote >= 2) {
        arm.position.y += 0.1 + Math.sin(performance.now() / 120 + i * 3) * 0.05;
        arm.rotation.x = 1.6;
      }
    });

    trick.time += dt * (body.grounded ? LAND_RATE : 1);
    if (body.grounded) trick.combo = 0;

    // Patada.
    kickTime += dt;
    const kick = kickTime < 0.42 ? Math.sin((kickTime / 0.42) * Math.PI) : 0;
    kickLeg.visible = kick > 0.05;
    kickLeg.position.set(0.24, -0.5, -0.24);
    kickLeg.scale.setScalar(0.8);
    kickLeg.rotation.set(kick * 1.85, 0, -0.12);
    kickLeg.userData.knee.rotation.x = -(1 - kick) * 1.4;

    // Cuerpo propio visible al mirar hacia abajo.
    // En primera persona no se ven la cabeza ni los brazos (se dibujan aparte), y el cuerpo va algo atrás.
    const third = !!settings.third;
    const back = third ? 0 : 0.3;
    self.head.visible = third;
    for (const arm of self.arms) arm.visible = third;
    self.group.position.set(body.x + Math.sin(yaw) * back, body.y, body.z + Math.cos(yaw) * back);
    self.group.rotation.y = yaw;
    // En caída libre no se dibuja el cuerpo propio: taparía la vista.
    self.update(dt, { speed, grounded: body.grounded, vy: Math.max(-10, body.vy), emote: third ? myEmote : 0, tumbling: third && body.stun > 0 });
    self.group.visible = third || !diving;
    focus.set(body.x, body.y, body.z);
  }

  function hud(t) {
    const countdown = -t;
    if (countdown > 0) {
      const n = Math.ceil(countdown);
      if (n <= 3 && n !== countdownShown) {
        countdownShown = n;
        sfx.beep();
      }
      ui.countdown(n <= 3 ? String(n) : '¿Listos?');
    } else if (countdownShown !== 0) {
      countdownShown = 0;
      if (countdown > -1.5) {
        sfx.go();
        ui.countdown('¡YA!', 800);
      } else ui.countdown(null);
    }
    const mine = me();
    ui.hud({
      remaining: room.matchSeconds - Math.max(0, t),
      lives: room.maxFalls - (mine?.falls ?? 0),
      maxLives: room.maxFalls,
      players: room.players.filter((p) => !p.spectator).map((p) => ({
        ...p,
        ratio: war() ? 0 : Math.max(0, p.id === myId ? progress : p.progress) / course.finishIndex,
        me: p.id === myId,
      })),
      checkpoints: war() ? [] : course.checkpoints.map((i) => i / course.finishIndex),
      section: course.platforms[Math.max(0, progress)].section,
      war: war(),
      status,
      boost: body.boost > 0,
      frozen: status === 'run' && body.frozen > 0,
      powers: powerState(t),
    });
  }

  return {
    scene,
    camera,
    viewScene,
    viewCamera,
    startRound,
    onRoom,
    onFalls,
    kick() {
      if (status !== 'run' || elapsed() < 0) return;
      kickTime = 0;
      sfx.kick();
      self.kick();
      // La posición va por delante para que el servidor apunte bien.
      net.send({ t: 'state', p: [body.x, body.y, body.z], yaw, a: body.grounded ? 0 : 2 });
      net.send({ t: 'kick' });
      if (war() ? elapsed() < 3 : progress === 0) ui.toast(war() ? 'Todavía no vale pegar' : 'En la salida no valen las patadas', '');
    },
    onKicked(msg) {
      if (status !== 'run') return;
      if (msg.v) launch(body, ...strikeVelocity(course, body, msg.v), msg.stun);
      if (msg.noJump) disarm(body);
      if (msg.freeze) body.frozen = msg.freeze;
      shake = msg.v ? 0.6 : 0.2;
      sfx.hit();
      const name = room.players.find((p) => p.id === msg.from)?.name ?? 'Alguien';
      const text = { patada: 'te ha pateado', onda: 'te ha lanzado con una onda', gancho: 'te ha enganchado', hielo: 'te ha congelado' }[msg.k];
      ui.toast(`¡${name} ${text}!`, 'fall');
    },
    usePower,
    onMiss(msg) {
      delete readyAt[msg.k];
      ui.toast(msg.start ? (war() ? 'Todavía no valen los poderes' : 'En la salida no valen los poderes') : 'No tienes a nadie a tiro', '');
    },
    onPower(msg) {
      const at = new THREE.Vector3(...msg.from);
      const mine = msg.id === myId;
      if (!mine) remotes.get(msg.id)?.paul.kick();
      if (mine || at.distanceTo(focus) < 40) sfx[msg.k]();
      if (msg.k === 'onda') {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.09, 8, 48), glow('#ffe066'));
        ring.rotation.x = Math.PI / 2;
        ring.position.copy(at).y += 0.6;
        addEffect(ring, 0.45, (m, k) => m.scale.setScalar(0.4 + k * POWERS.onda.range));
        particles.burst(at.x, at.y + 0.4, at.z, ['#ffffff', '#ffe066', '#ff8a3d'], 50, { speed: 9, up: 1.5, size: 0.12, life: 0.45 });
        return;
      }
      for (const id of msg.hits) {
        const target = id === myId ? new THREE.Vector3(body.x, body.y, body.z) : remotes.get(id)?.paul.group.position;
        if (!target) continue;
        // El rayo sale un poco por debajo de la cabeza para que se vea en primera persona.
        const a = at.clone().setY(at.y + 0.95);
        const b = target.clone().setY(target.y + 1);
        const length = a.distanceTo(b);
        const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, length, 8), glow(msg.k === 'gancho' ? '#ffb347' : '#9fe4ff'));
        beam.position.lerpVectors(a, b, 0.5);
        beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
        addEffect(beam, 0.5);
        particles.burst(b.x, b.y, b.z, msg.k === 'gancho' ? ['#ffb347', '#ffffff'] : ['#d6f6ff', '#6fd0ff', '#ffffff'], 26, { speed: 3, up: 2, size: 0.11, life: 0.6 });
      }
    },
    onOtherKick(id) {
      remotes.get(id)?.paul.kick();
    },
    onThud(id) {
      const r = remotes.get(id);
      if (!r) return;
      const at = r.paul.group.position;
      sfx.thud();
      particles.burst(at.x, at.y + 1, at.z, ['#ffffff', '#ffb347'], 16, { speed: 3.5, up: 2, size: 0.09, life: 0.35 });
    },
    onEmote(id, e) {
      const r = remotes.get(id);
      if (r) {
        r.emote = e;
        r.until = performance.now() + 2500;
      }
    },
    get firstPerson() {
      return status === 'run' || status === 'falling' || status === 'done';
    },
    get running() {
      return status === 'run';
    },
    get spectating() {
      return status === 'watch' || status === 'out';
    },
    onKey(code, down) {
      if (!down) {
        keys.delete(code);
        return;
      }
      keys.add(code);
      if (code === 'Space') jumpQueued = true;
      const emote = { Digit1: 1, Digit2: 2, Digit3: 3 }[code];
      if (emote) {
        myEmote = emote;
        emoteUntil = performance.now() + 2200;
        sfx.emote();
        net.send({ t: 'emote', e: emote });
      }
      if (status === 'watch' || status === 'out') {
        if (code === 'KeyQ') spectateIndex--;
        if (code === 'KeyE') spectateIndex++;
        return;
      }
      if (code === 'KeyF') doTrick();
      const power = Object.keys(POWERS).find((id) => POWERS[id].key === code);
      if (power) usePower(power);
    },
    releaseKeys() {
      keys.clear();
    },
    nextSpectate() {
      spectateIndex++;
    },
    onMouse(dx, dy) {
      const k = 0.0022 * settings.sensitivity;
      yaw -= dx * k;
      pitch = Math.max(-1.45, Math.min(1.45, pitch - dy * k));
    },
    update(dt) {
      if (!room || !view) return;
      const t = elapsed();
      if (war()) {
        setArena(course, t);
        if (t > SHRINK_AFTER && !shrinking) {
          shrinking = true;
          ui.banner('¡SE ENCOGE!', 'La arena se hace cada vez más pequeña', 'out', 2500);
        }
      }
      if (t >= 0) physics(dt, t);
      if (status === 'falling') {
        fallTimer += dt;
        // Sigue cayendo mientras el servidor confirma.
        body.vy = Math.max(-40, body.vy - PHYS.gravity * dt);
        body.y += body.vy * dt;
        if (fallTimer > 2.5) {
          status = 'run';
          respawn();
        }
      }
      if (performance.now() > emoteUntil) myEmote = 0;
      updateRemotes(dt);
      if (this.firstPerson) {
        firstPersonCamera(dt);
        ui.spectating(undefined);
      } else spectatorCamera(dt, t);
      if (!this.firstPerson) self.group.visible = false;
      collide();
      freefallHint();
      marker.update(body, world, t);
      if (!this.firstPerson) marker.group.visible = false;

      view.update(dt, t, world);
      particles.update(dt);
      updateEffects(dt);
      const section = course.platforms[Math.max(0, progress)].section;
      sky.setSection(section);
      sky.update(dt, focus);
      setWind(this.firstPerson ? Math.min(1, Math.max(0, (Math.abs(body.vy) - 9) / 20) + Math.hypot(body.vx, body.vz) / 90) : 0.05);

      sendIn -= dt;
      if (sendIn <= 0 && status === 'run' && t >= -1) {
        sendIn = 0.066;
        const moving = Math.hypot(body.vx, body.vz) > 1;
        const round = (v) => Math.round(v * 100) / 100;
        net.send({ t: 'state', p: [round(body.x), round(body.y), round(body.z)], yaw: round(yaw), a: (moving ? 1 : 0) | (body.grounded ? 0 : 2) | (body.stun > 0 ? 4 : 0) | (body.frozen > 0 ? 8 : 0) | trickBits() });
      }
      hud(t);
    },
    stop() {
      setWind(0);
      keys.clear();
      room = null;
    },
    resize() {
      camera.aspect = viewCamera.aspect = innerWidth / innerHeight;
      camera.updateProjectionMatrix();
      viewCamera.updateProjectionMatrix();
    },
    debug: () => ({ body, status, progress, checkpoint, course, world, spectateId }),
  };
}
