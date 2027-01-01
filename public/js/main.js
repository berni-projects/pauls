// Punto de entrada: pantallas, red y bucle de dibujo.
import * as THREE from 'three';
import { sanitizeLook, randomLook, sanitizeName, DEFAULT_LOOK } from '/shared/constants.js';
import { createNet } from './net.js';
import { createUI } from './ui.js';
import { createStage } from './stage.js';
import { createGame } from './game.js';
import { createPong } from './pong.js';
import { createFut } from './fut.js';
import { sfx, unlock, setVolume, setMusic } from './audio.js';

const ui = createUI();
const { $ } = ui;

function load() {
  try {
    return JSON.parse(localStorage.getItem('skypauls')) || {};
  } catch {
    return {};
  }
}
const saved = load();
const settings = { sensitivity: 1, volume: 0.7, music: true, shadows: true, fov: 78, ...saved.settings };
let look = sanitizeLook(saved.look || DEFAULT_LOOK);
const unlocked = Array.isArray(saved.unlocked) ? saved.unlocked : [];
const save = () => localStorage.setItem('skypauls', JSON.stringify({ name: $('name').value, look, settings, unlocked }));

await document.fonts.ready.catch(() => {});

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas: $('game'), antialias: true, powerPreference: 'high-performance' });
} catch (error) {
  $('error').textContent = 'Tu navegador no puede mostrar gráficos 3D (WebGL). Prueba con Chrome, Edge o Firefox actualizados.';
  throw error;
}
renderer.autoClear = false;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

function applyQuality() {
  renderer.setPixelRatio(Math.min(devicePixelRatio, settings.shadows ? 1.75 : 1));
  renderer.setSize(innerWidth, innerHeight);
  if (renderer.shadowMap.enabled !== settings.shadows) {
    renderer.shadowMap.enabled = settings.shadows;
    for (const scene of [stage?.scene, game?.scene, pong?.scene, fut?.scene]) scene?.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => { m.needsUpdate = true; }); });
  }
}

let myId = null;
let room = null;
let screen = 'menu';
const net = createNet(onMessage, onDisconnect);
const stage = createStage();
const game = createGame({ net, ui, settings });
const pong = createPong({ net, ui });
const fut = createFut({ net, settings });
let mode = 'sky'; // 'sky' (parkour), 'war', 'pong' o 'fut'

applyQuality();
setVolume(settings.volume);
setMusic(settings.music);

// Algunos navegadores no permiten cambiar la dirección de un archivo local.
function setAddress(url) {
  try {
    history.replaceState(null, '', url);
  } catch { /* sin importancia */ }
}

function goTo(next) {
  screen = next;
  ui.show(next === 'game' ? 'hud' : next);
}

function toMenu(message) {
  if (document.pointerLockElement) document.exitPointerLock();
  game.stop();
  pong.stop();
  fut.stop();
  room = null;
  goTo('menu');
  stage.showMenu(look);
  ui.error(message);
}

function onDisconnect() {
  if (screen !== 'menu' && screen !== 'modes') toMenu('Se perdió la conexión con el servidor.');
}

function onMessage(msg) {
  if (room?.game === 'pong' && screen === 'pong' && ['match', 'shot', 'swing', 'point', 'pp', 'turbo', 'emote'].includes(msg.t)) {
    pong.onMessage(msg);
    return;
  }
  switch (msg.t) {
    case 'futev':
      fut.onEvent(msg);
      break;
    case 'fut':
      if (screen === 'fut') fut.onState(msg.state);
      break;
    case 'welcome':
      myId = msg.id;
      break;
    case 'room':
      onRoom(msg);
      break;
    case 'falls':
      game.onFalls(msg);
      break;
    case 'kicked':
      if (screen === 'game') game.onKicked(msg);
      break;
    case 'power':
      if (screen === 'game') game.onPower(msg);
      break;
    case 'miss':
      if (screen === 'game') game.onMiss(msg);
      break;
    case 'kick':
      if (screen === 'game' && msg.id !== myId) game.onOtherKick(msg.id);
      break;
    case 'thud':
      if (screen === 'game') game.onThud(msg.id);
      break;
    case 'emote': {
      if (screen === 'game') game.onEmote(msg.id, msg.e);
      else if (screen === 'fut') fut.onEmote(msg.id, msg.e);
      else if (screen === 'lobby') stage.emote(room.players.findIndex((p) => p.id === msg.id), msg.e);
      break;
    }
    case 'feed':
      ui.feed(msg.text, msg.kind);
      break;
    case 'status':
    case 'error':
      ui.error(msg.message);
      break;
  }
}

function onRoom(data) {
  const previous = room;
  room = data;
  setAddress(`?sala=${data.code}${debug ? '&debug' : ''}`);
  if (data.phase === 'lobby') {
    if (screen !== 'lobby') {
      if (document.pointerLockElement) document.exitPointerLock();
      game.stop();
      pong.stop();
      fut.stop();
      goTo('lobby');
    }
    ui.lobby(data, myId);
    stage.showLobby(data.players, myId);
  } else if (data.phase === 'results') {
    if (screen !== 'results') {
      if (document.pointerLockElement) document.exitPointerLock();
      game.stop();
      pong.stop();
      fut.stop();
      $('pause').hidden = true;
      goTo('results');
      if (data.results.find((r) => r.id === myId && r.place === 1 && !r.eliminated)) sfx.finish();
    }
    if (data.game === 'fut') ui.futResults(data, myId);
    else if (data.game === 'pong') ui.pongResults(data, myId);
    else ui.results(data, myId);
    stage.showPodium(data.results);
  } else if (data.game === 'pong') {
    if (screen !== 'pong') {
      goTo('pong');
      document.activeElement?.blur();
      pong.start(data, myId);
    }
  } else if (data.game === 'fut') {
    if (screen !== 'fut' || previous?.seed !== data.seed) {
      ui.resetRound();
      goTo('fut');
      document.activeElement?.blur();
      fut.start(data, myId);
      // En primera persona hay que capturar el ratón; en televisión se juega con él a la vista.
      if (!fut.firstPerson && document.pointerLockElement) document.exitPointerLock();
      $('overlay').querySelector('h2').textContent = '¡Al campo!';
      $('overlay').hidden = !fut.firstPerson || !!document.pointerLockElement;
      $('pause').hidden = true;
    } else fut.onRoom(data);
  } else if (screen !== 'game' || previous?.seed !== data.seed) {
    // (una ronda nueva siempre trae semilla nueva)
    ui.resetRound();
    goTo('game');
    game.startRound(data, myId);
    $('overlay').querySelector('h2').textContent = '¡A saltar!';
    $('overlay').hidden = !!document.pointerLockElement;
  } else game.onRoom(data);
}

// Códigos secretos: se teclean (o se escriben en la casilla de CÓDIGO) y se confirman con Enter.
const CODES = { 1962: { skin: 'fasta', name: 'FASTA skin' }, 2026: { skin: 'noel', name: 'skin de Papá Noel' }, 616: { skin: 'duque', name: 'skin Duque D' }, 123: { skin: 'zombi', name: 'skin Zombi' }, 2022: { skin: 'messi', name: 'skin de Messi 2022' }, 777: { skin: 'ronaldo', name: 'skin de Cristiano Ronaldo' }, 2016: { skin: 'retro2016', name: 'skin 2016' } };
let typed = '';
let toastTimer = 0;
function redeem(code) {
  const prize = CODES[code];
  if (!prize) return false;
  if (!unlocked.includes(prize.skin)) unlocked.push(prize.skin);
  look.skin = prize.skin;
  ui.buildEditor(look, edited, unlocked);
  save();
  ui.error('');
  // En la sala de espera se avisa para que la vean todos al momento.
  if (screen === 'lobby') net.send({ t: 'look', look });
  else stage.showMenu(look);
  sfx.finish();
  $('unlock-toast').textContent = `🎉 ¡Desbloqueaste la ${prize.name}!`;
  $('unlock-toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('unlock-toast').hidden = true; }, 3500);
  return true;
}
addEventListener('keydown', (e) => {
  if (e.repeat || e.target.matches('input, select') || !['menu', 'modes', 'lobby'].includes(screen)) return;
  if (e.key === 'Enter') {
    // Que el Enter del código no pulse además el botón que tenga el foco.
    if (redeem(typed) || redeem(typed.slice(-3))) e.preventDefault();
    typed = '';
  } else typed = /^\d$/.test(e.key) ? (typed + e.key).slice(-4) : '';
});

async function join(how) {
  if (how === 'code' && redeem($('join-code').value.trim())) {
    $('join-code').value = '';
    return;
  }
  unlock();
  sfx.click();
  ui.error('');
  const name = sanitizeName($('name').value);
  $('name').value = name;
  const code = $('join-code').value.trim().toUpperCase();
  if (how === 'code' && code.length !== 4) return ui.error('Escribe el código de 4 letras.');
  save();
  try {
    await net.connect();
    net.send({ t: 'join', mode: how, code, name, look, game: mode });
  } catch (error) {
    ui.error(error.message);
  }
}

// ---------- Interfaz ----------
const params = new URLSearchParams(location.search);
const debug = params.has('debug');
$('name').value = saved.name || `Paul${Math.floor(10 + Math.random() * 90)}`;
$('join-code').value = (params.get('sala') || '').slice(0, 4).toUpperCase();
const edited = (_, quiet) => {
  if (!quiet) sfx.click();
  save();
  stage.showMenu(look);
};
ui.buildEditor(look, edited, unlocked);
$('random').addEventListener('click', () => {
  Object.assign(look, randomLook(), { skin: look.skin }); // la skin secreta se queda puesta
  ui.buildEditor(look, edited, unlocked);
  save();
  sfx.emote();
  stage.showMenu(look);
});
$('bots').addEventListener('click', () => join('bots'));
$('quick').addEventListener('click', () => join('quick'));
for (const [id, key] of [['cfg-level', 'level'], ['cfg-difficulty', 'difficulty'], ['cfg-bots', 'bots'], ['cfg-points', 'points']]) {
  $(id).addEventListener('change', (e) => net.send({ t: 'config', [key]: key === 'bots' || key === 'points' ? Number(e.target.value) : e.target.value }));
}
$('create').addEventListener('click', () => join('create'));
$('join').addEventListener('click', () => join('code'));
$('join-code').addEventListener('keydown', (e) => { if (e.key === 'Enter') join('code'); });
$('team-switch').addEventListener('click', () => { sfx.click(); net.send({ t: 'team' }); });
$('keeper-toggle').addEventListener('click', () => { sfx.click(); net.send({ t: 'keeper' }); });
$('start').addEventListener('click', () => { sfx.click(); net.send({ t: 'start' }); });
$('again').addEventListener('click', () => { sfx.click(); net.send({ t: 'lobby' }); });
for (const id of ['leave-lobby', 'leave-results', 'leave-game']) {
  $(id).addEventListener('click', () => {
    net.send({ t: 'leave' });
    setAddress(location.pathname + (debug ? '?debug' : ''));
    toMenu('');
  });
}
const copyLabel = location.protocol === 'file:' ? 'Copiar código de sala' : 'Copiar enlace de invitación';
$('copy').textContent = copyLabel;
$('copy').addEventListener('click', async () => {
  // Abierto como archivo no hay enlace que compartir: se copia el código.
  const local = location.protocol === 'file:';
  const link = local ? room.code : `${location.origin}${location.pathname}?sala=${room.code}`;
  try {
    await navigator.clipboard.writeText(link);
    $('copy').textContent = local ? '¡Código copiado!' : '¡Enlace copiado!';
  } catch {
    $('copy').textContent = link;
  }
  setTimeout(() => { $('copy').textContent = copyLabel; }, 4000);
});

const bindSetting = (id, key, apply) => {
  const input = $(id);
  if (input.type === 'checkbox') input.checked = settings[key];
  else input.value = settings[key];
  input.addEventListener('input', () => {
    settings[key] = input.type === 'checkbox' ? input.checked : Number(input.value);
    apply?.(settings[key]);
    save();
  });
};
bindSetting('sensitivity', 'sensitivity');
bindSetting('volume', 'volume', setVolume);
bindSetting('music', 'music', setMusic);
bindSetting('shadows', 'shadows', applyQuality);
bindSetting('fov', 'fov');

// ---------- Elegir juego ----------
const MODES = {
  sky: { words: ['SKY', 'PAULS'], tag: 'Parkour y caída libre · 4 minutos · 4 vidas', bots: 'Jugar contra bots' },
  war: { words: ['GUERRA', 'PAULS'], tag: 'Todos contra todos · tira a los demás de la arena · 3 vidas', bots: 'Jugar contra bots' },
  fut: { words: ['FUT', 'PAUL'], tag: 'Fútbol 5 contra 5 en el cielo · dos tiempos y penaltis', bots: 'Jugar contra bots' },
  pong: { words: ['PIN', 'PAUNG'], tag: 'Ping pong en el cielo · contra bot u online', bots: 'Jugar contra el bot' },
};
function chooseMode(next) {
  mode = next;
  const info = MODES[next];
  document.querySelectorAll('.logo h1 span').forEach((node, i) => { node.textContent = info.words[i]; });
  document.querySelector('.logo p').textContent = info.tag;
  $('bots').firstChild.textContent = `${info.bots} `;
  ui.error('');
  goTo('menu');
}
for (const card of document.querySelectorAll('[data-mode]')) {
  card.addEventListener('click', () => { unlock(); sfx.click(); chooseMode(card.dataset.mode); });
}
$('change-mode').addEventListener('click', () => { sfx.click(); goTo('modes'); });

// ---------- Ratón y teclado ----------
const canvas = $('game');
async function lock() {
  unlock();
  try {
    await canvas.requestPointerLock();
  } catch {
    // El navegador exige un momento entre soltar y volver a capturar el ratón.
  }
}
$('play').addEventListener('click', lock);
$('resume').addEventListener('click', () => {
  if (screen === 'pong' || (screen === 'fut' && !fut.firstPerson)) $('pause').hidden = true;
  else lock();
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('mouseup', (e) => { if (screen === 'fut') fut.mouseUp(e.button); });
canvas.addEventListener('mousedown', (e) => {
  if (screen === 'fut') {
    unlock();
    if (fut.firstPerson && !document.pointerLockElement) lock();
    else fut.mouseDown(e.button);
    return;
  }
  if (screen !== 'game' || e.button !== 0) return;
  // El primer clic captura el ratón; los siguientes patean o cambian de jugador.
  if (!document.pointerLockElement) lock();
  else if (game.spectating) game.nextSpectate();
  else game.kick();
});
document.addEventListener('pointerlockchange', () => {
  const locked = !!document.pointerLockElement;
  if (screen !== 'game' && !(screen === 'fut' && fut.firstPerson)) return;
  $('overlay').hidden = true;
  $('pause').hidden = locked;
  if (!locked) {
    game.releaseKeys();
    fut.releaseKeys();
  }
});
document.addEventListener('mousemove', (e) => {
  if (screen === 'game' && document.pointerLockElement) game.onMouse(e.movementX, e.movementY);
  if (screen !== 'fut') return;
  if (!fut.firstPerson) fut.onPointer(e.clientX, e.clientY);
  else if (document.pointerLockElement) fut.onMouse(e.movementX, e.movementY);
});
addEventListener('keydown', (e) => {
  if (e.target.matches('input, select')) return;
  if (screen === 'lobby' && ['Digit1', 'Digit2', 'Digit3'].includes(e.code)) net.send({ t: 'emote', e: Number(e.code.slice(5)) });
  if (screen === 'pong') {
    if (['Space', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    if (e.code === 'Escape') $('pause').hidden = !$('pause').hidden;
    else if (!e.repeat) {
      if (['Digit1', 'Digit2', 'Digit3'].includes(e.code)) net.send({ t: 'emote', e: Number(e.code.slice(5)) });
      pong.onKey(e.code, true);
    }
    return;
  }
  if (screen === 'fut') {
    if (['Space', 'Tab', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
    if (e.code === 'F2') {
      e.preventDefault();
      if (e.repeat) return;
      fut.toggleView();
      save();
      $('overlay').hidden = $('pause').hidden = true;
      if (fut.firstPerson) lock();
      else if (document.pointerLockElement) document.exitPointerLock();
    } else if (e.code === 'Escape') {
      // En primera persona, Esc suelta el ratón y la pausa sale sola.
      if (fut.firstPerson) return;
      $('pause').hidden = !$('pause').hidden;
      fut.releaseKeys();
    } else if (!e.repeat) fut.onKey(e.code, true);
    return;
  }
  if (screen !== 'game') return;
  if (e.code === 'F2') {
    e.preventDefault();
    if (e.repeat) return;
    settings.third = !settings.third;
    save();
    ui.toast(settings.third ? 'Cámara en tercera persona' : 'Cámara en primera persona', '');
    return;
  }
  if (['Space', 'Tab', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
  if (e.code === 'Tab') $('board').classList.add('big');
  if (!e.repeat) game.onKey(e.code, true);
});
addEventListener('keyup', (e) => {
  if (e.code === 'Tab') $('board').classList.remove('big');
  game.onKey(e.code, false);
  pong.onKey(e.code, false);
  fut.onKey(e.code, false);
});
addEventListener('blur', () => { game.releaseKeys(); pong.releaseKeys(); fut.releaseKeys(); });
addEventListener('resize', () => {
  applyQuality();
  stage.resize();
  game.resize();
  pong.resize();
  fut.resize();
});

// ---------- Bucle ----------
function draw(dt) {
  renderer.clear();
  if (screen === 'game') {
    game.update(dt);
    renderer.render(game.scene, game.camera);
    if (game.firstPerson && !settings.third) {
      renderer.clearDepth();
      renderer.render(game.viewScene, game.viewCamera);
    }
  } else if (screen === 'fut') {
    fut.update(dt);
    renderer.render(fut.scene, fut.camera);
  } else if (screen === 'pong') {
    pong.update(dt);
    renderer.render(pong.scene, pong.camera);
  } else {
    stage.update(dt);
    renderer.render(stage.scene, stage.camera);
  }
}
let last = performance.now();
renderer.setAnimationLoop((now) => {
  const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
  last = now;
  draw(dt);
});

if (debug) window.__game = { game, pong, fut, net, renderer, draw, state: () => ({ screen, room, myId }) };

toMenu('');
// Con un enlace de invitación se va directo a la sala; si no, primero se elige juego.
if (!params.get('sala')) goTo('modes');
// La intro del estudio empieza cuando todo está cargado; al depurar se omite.
const intro = $('intro');
function endIntro(event) {
  // La tecla que salta la intro no hace nada más.
  event?.stopImmediatePropagation?.();
  intro.remove();
  removeEventListener('keydown', endIntro, true);
}
intro.addEventListener('pointerdown', () => { unlock(); endIntro(); });
intro.addEventListener('animationend', (e) => { if (e.target === intro) endIntro(); });
addEventListener('keydown', endIntro, true);
if (debug) endIntro();
document.body.classList.add('ready');
