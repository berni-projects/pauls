import { POWERS } from '/shared/powers.js';
// Interfaz HTML. Todo texto de jugadores se inserta con textContent.
import { LOOKS, WEIGHT, LEVELS, DIFFICULTIES, hsvToHex } from '/shared/constants.js';
import { SECTIONS } from '/shared/course.js';
import { portrait } from './paul.js';

const $ = (id) => document.getElementById(id);

export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value);
  }
  node.append(...children.filter(Boolean));
  return node;
}

// Partes del Paul que se pueden pintar de cualquier color.
const PAINT = { color: 'Cuerpo', eyes: 'Ojos', hair: 'Pelo', accent: 'Accesorios' };
const QUICK = ['#ff4f5e', '#ff8a3d', '#ffd43b', '#43d17a', '#2fc6d6', '#4a7dff', '#9b5cff', '#ff6fc4', '#ffffff', '#23202e'];

function hexToHsv(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const v = Math.max(r, g, b);
  const d = v - Math.min(r, g, b);
  const h = !d ? 0 : v === r ? ((g - b) / d + 6) % 6 : v === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, v ? d / v : 0, v];
}

function colorPicker(look, onChange) {
  let target = 'color';
  let hsv = hexToHsv(look[target]);
  const targets = el('div', { class: 'choices targets' });
  const bars = [['Color', 360], ['Intensidad', 100], ['Brillo', 100]].map(([label, max]) => el('input', { type: 'range', class: 'bar', min: 0, max, step: 1, 'aria-label': label }));
  const swatches = el('div', { class: 'swatches' });
  const paint = () => {
    const [h, s, v] = hsv;
    const stops = (list) => `linear-gradient(90deg, ${list.join()})`;
    bars[0].style.background = stops([0, 60, 120, 180, 240, 300, 360].map((x) => hsvToHex(x % 360, 1, 1)));
    bars[1].style.background = stops([hsvToHex(h, 0, v), hsvToHex(h, 1, v)]);
    bars[2].style.background = stops(['#000000', hsvToHex(h, s, 1)]);
    for (const bar of bars) bar.style.setProperty('--now', look[target]);
    for (const b of targets.children) {
      b.classList.toggle('on', b.dataset.value === target);
      b.firstChild.style.background = look[b.dataset.value];
    }
  };
  const sync = () => {
    bars[0].value = Math.round(hsv[0]);
    bars[1].value = Math.round(hsv[1] * 100);
    bars[2].value = Math.round(hsv[2] * 100);
    paint();
  };
  for (const [key, name] of Object.entries(PAINT)) {
    const b = el('button', { type: 'button', class: 'choice', 'data-value': key }, el('i'), name);
    b.addEventListener('click', () => { target = key; hsv = hexToHsv(look[key]); sync(); });
    targets.append(b);
  }
  for (const bar of bars) {
    bar.addEventListener('input', () => {
      hsv = [Number(bars[0].value) % 360, bars[1].value / 100, bars[2].value / 100];
      look[target] = hsvToHex(...hsv);
      paint();
      onChange(look, true);
    });
  }
  for (const value of QUICK) {
    const b = el('button', { type: 'button', class: 'swatch', 'aria-label': `Color ${value}` });
    b.style.background = value;
    b.addEventListener('click', () => { look[target] = value; hsv = hexToHsv(value); sync(); onChange(look); });
    swatches.append(b);
  }
  sync();
  return el('div', { class: 'field picker' }, el('span', { text: 'Colores' }), targets, ...bars, swatches);
}
// Opciones con texto del PM.
const CHOICES = {
  style: { title: 'Peinado', names: { calvo: 'Nada', corto: 'Corto', rapado: 'Rapado', cresta: 'Cresta', coleta: 'Coleta', melena: 'Melena' } },
  beard: { title: 'Vello facial', names: { ninguna: 'Nada', barba: 'Barba', bigote: 'Bigote', perilla: 'Perilla' } },
  glasses: { title: 'Gafas', names: { ninguna: 'Nada', sol: 'De sol', deportivas: 'Deportivas' } },
  hat: { title: 'Cabeza', names: { ninguno: 'Nada', gorra: 'Gorra', casco: 'Casco', gorro: 'Gorro', auriculares: 'Cascos de audio' } },
  extra: { title: 'Equipo', names: { ninguno: 'Nada', mochila: 'Mochila', paracaidas: 'Paracaídas', chaleco: 'Chaleco' } },
};

export function createUI() {
  const screens = ['modes', 'menu', 'lobby', 'hud', 'pong', 'fut', 'results'];
  let timers = {};
  let marks = new Map();
  let lastLives = null;
  let hudKey = '';

  const later = (name, fn, ms) => {
    clearTimeout(timers[name]);
    timers[name] = setTimeout(fn, ms);
  };
  const clock = (s) => {
    const v = Math.max(0, Math.ceil(s));
    return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`;
  };
  const seconds = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, '0')}`;

  return {
    $,
    show(name) {
      for (const s of screens) $(s).hidden = s !== name;
      if (name !== 'hud') {
        $('overlay').hidden = true;
        $('pause').hidden = true;
        $('countdown').hidden = true;
        $('banner').hidden = true;
      }
    },
    isLocked: () => !!document.pointerLockElement,
    sectionName: (i) => SECTIONS[i],

    buildEditor(look, onChange, unlocked = []) {
      const root = $('editor');
      root.replaceChildren();
      const select = (container, key, value) => {
        look[key] = value;
        for (const b of container.children) b.classList.toggle('on', b.dataset.value === value);
        onChange(look);
      };
      // Peso: cambia cómo se juega.
      const value = el('b', { text: `${look.weight} kg` });
      const hint = el('small');
      const describe = () => {
        value.textContent = `${look.weight} kg`;
        hint.textContent = look.weight < 68 ? 'Ligero: corres más, pero las patadas te lanzan lejos.'
          : look.weight > 92 ? 'Pesado: pegas fuerte y aguantas, pero eres más lento y rompes antes el suelo.'
            : 'Equilibrado: ni ventaja ni castigo.';
      };
      const slider = el('input', { type: 'range', min: WEIGHT.min, max: WEIGHT.max, step: 1, 'aria-label': 'Peso' });
      slider.value = look.weight;
      slider.addEventListener('input', () => { look.weight = Number(slider.value); describe(); });
      slider.addEventListener('change', () => onChange(look));
      describe();
      root.append(colorPicker(look, onChange));
      root.append(el('div', { class: 'field weight' }, el('span', {}, 'Peso ', value), slider, hint));

      // Las skins secretas solo aparecen una vez desbloqueadas.
      const skins = unlocked.length ? { skin: { title: 'Skins secretas', names: { ninguna: 'Nada', fasta: 'FASTA skin', noel: 'Papá Noel', duque: 'Duque D', zombi: 'Zombi', messi: 'Messi 2022', ronaldo: 'Cristiano Ronaldo', retro2016: '2016' } } } : {};
      for (const [key, { title, names }] of Object.entries({ ...skins, ...CHOICES })) {
        const row = el('div', { class: 'choices' });
        for (const option of LOOKS[key].filter((o) => key !== 'skin' || o === 'ninguna' || unlocked.includes(o))) {
          const b = el('button', { type: 'button', class: option === look[key] ? 'choice on' : 'choice', 'data-value': option, 'aria-label': `${title}: ${names[option]}`, text: names[option] });
          b.addEventListener('click', () => select(row, key, option));
          row.append(b);
        }
        root.append(el('div', { class: 'field' }, el('span', { text: title }), row));
      }

    },

    lobby(room, myId) {
      $('code').textContent = room.code;
      const offline = room.code === 'BOTS' || room.code === 'SOLO';
      const pong = room.game === 'pong';
      const war = room.game === 'war';
      const fut = room.game === 'fut';
      $('cfg-level').parentElement.hidden = pong || war || fut;
      $('cfg-bots').parentElement.hidden = pong || fut;
      $('cfg-points').parentElement.hidden = !pong && !fut;
      $('cfg-points').parentElement.firstChild.textContent = fut ? 'Cada tiempo' : 'Puntos';
      $('rules-fut').hidden = !fut;
      $('team-switch').hidden = $('keeper-toggle').hidden = !fut;
      $('rules-sky').hidden = pong || war || fut;
      $('rules-war').hidden = !war;
      $('rules-pong').hidden = !pong;
      $('lobby-kind').textContent = offline ? 'Sin conexión' : room.isPublic ? 'Sala pública' : 'Sala privada';
      $('copy').hidden = offline;
      $('player-count').textContent = `${room.players.length}/${pong ? 2 : fut ? 10 : 12}`;
      const humans = room.players.filter((p) => !p.bot).length;
      const fill = (id, entries, value) => {
        const select = $(id);
        const signature = entries.map((e) => e[0]).join();
        if (select.dataset.signature !== signature) {
          select.dataset.signature = signature;
          select.replaceChildren(...entries.map(([v, text]) => el('option', { value: v, text })));
        }
        select.value = value;
        select.disabled = room.hostId !== myId;
      };
      fill('cfg-difficulty', Object.entries(DIFFICULTIES), room.difficulty);
      if (pong) fill('cfg-points', [['6', '6'], ['11', '11']], String(room.points));
      else if (fut) fill('cfg-points', [['2', '2 min'], ['3', '3 min'], ['5', '5 min']], String(room.points));
      else {
      fill('cfg-level', Object.entries(LEVELS), room.level);
      fill('cfg-difficulty', Object.entries(DIFFICULTIES), room.difficulty);
      fill('cfg-bots', Array.from({ length: 13 - humans }, (_, i) => [String(i), String(i)]), String(room.players.length - humans));
      }
      $('player-list').replaceChildren(
        ...[...room.players].sort((a, b) => (a.team ?? 0) - (b.team ?? 0)).map((p) =>
          el('li', { class: `${p.id === myId ? 'me' : ''}${fut ? ` team${p.team}` : ''}` },
            el('img', { src: portrait(p.look), alt: '' }),
            el('b', { text: p.name }),
            el('em', { text: `${pong ? '' : fut ? `${room.teams[p.team] ?? ''}${p.role === 0 ? ' 🧤' : ''} · ` : `${p.look.weight} kg · `}${p.bot ? 'BOT' : p.id === room.hostId ? 'Anfitrión' : 'Listo'}` }))),
      );
      const host = room.hostId === myId;
      $('start').hidden = !host;
      $('waiting').hidden = host;
    },

    error(message) {
      $('error').textContent = message || '';
    },

    hud({ remaining, lives, maxLives, players, checkpoints, section, status, boost, frozen, powers, war }) {
      document.querySelector('#hud .track').hidden = war;
      $('frost').classList.toggle('on', frozen);
      $('powers').hidden = status !== 'run';
      for (const power of powers) {
        const slot = $(`power-${power.id}`);
        slot.classList.toggle('ready', power.left === 0);
        slot.classList.toggle('aim', power.left === 0 && power.target !== null);
        slot.style.setProperty('--wait', power.left / power.cooldown);
        slot.querySelector('b').textContent = power.left > 0 ? Math.ceil(power.left) : POWERS[power.id].icon;
        slot.querySelector('em').textContent = power.left === 0 && power.target ? power.target : POWERS[power.id].name;
      }
      $('timer').textContent = clock(remaining);
      $('timer').classList.toggle('urgent', remaining <= 30);
      $('section').textContent = war ? `Guerra · quedan ${players.filter((p) => !p.eliminated).length}` : SECTIONS[section];
      $('speedlines').classList.toggle('on', boost);

      if (lives !== lastLives) {
        $('lives').replaceChildren(...Array.from({ length: maxLives }, (_, i) => el('i', { class: i < lives ? 'heart' : 'heart lost', text: '♥' })));
        lastLives = lives;
      }
      $('lives').hidden = status === 'watch';

      const track = $('track-marks');
      const key = players.map((p) => p.id).join() + '|' + checkpoints.length;
      if (key !== hudKey) {
        hudKey = key;
        marks = new Map();
        track.replaceChildren(
          ...checkpoints.slice(1).map((c) => {
            const tick = el('s');
            tick.style.left = `${c * 100}%`;
            return tick;
          }),
        );
        for (const p of players) {
          const mark = el('img', { src: portrait(p.look), alt: p.name, title: p.name, class: p.me ? 'mark me' : 'mark' });
          marks.set(p.id, mark);
          track.append(mark);
        }
      }
      for (const p of players) {
        const mark = marks.get(p.id);
        mark.style.left = `${p.ratio * 100}%`;
        mark.classList.toggle('dead', p.eliminated);
      }
      $('track-fill').style.width = `${(players.find((p) => p.me)?.ratio ?? 0) * 100}%`;

      const rank = (p) => (war ? (p.eliminated ? -100 : 0) + (maxLives - p.falls) * 10 + (p.kos ?? 0) / 100 : p.finishedAt !== null ? 1000 - p.finishedAt / 1000 : p.eliminated ? p.ratio - 10 : p.ratio);
      const sorted = [...players].sort((a, b) => rank(b) - rank(a));
      const rows = sorted.map((p, i) => [i + 1, p.name, p.finishedAt !== null ? '🏁' : p.eliminated ? '💀' : war ? `${p.kos ?? 0} 👊` : `${Math.round(p.ratio * 100)}%`, p.me, '♥'.repeat(Math.max(0, maxLives - p.falls))]);
      const signature = JSON.stringify(rows);
      const board = $('board');
      if (board.dataset.signature !== signature) {
        board.dataset.signature = signature;
        board.replaceChildren(...rows.map(([place, name, state, mine, hearts]) =>
          el('li', { class: mine ? 'me' : '' }, el('span', { text: place }), el('b', { text: name }), el('small', { text: hearts }), el('em', { text: state }))));
      }
    },

    spectating(name) {
      const bar = $('spectator');
      bar.hidden = name === undefined;
      $('crosshair').hidden = name !== undefined;
      if (name !== undefined) $('spectator-name').textContent = name ? `Observando a ${name}` : 'Esperando a que termine la partida';
    },

    countdown(text, hideAfter) {
      const node = $('countdown');
      if (text === null) {
        node.hidden = true;
        return;
      }
      if (node.textContent !== text || node.hidden) {
        node.textContent = text;
        node.hidden = false;
        node.style.animation = 'none';
        void node.offsetWidth;
        node.style.animation = '';
      }
      if (hideAfter) later('countdown', () => { node.hidden = true; }, hideAfter);
    },

    banner(title, subtitle, kind, ms) {
      const node = $('banner');
      node.className = kind;
      node.replaceChildren(el('h2', { text: title }), el('p', { text: subtitle }));
      node.hidden = false;
      later('banner', () => { node.hidden = true; }, ms);
    },

    toast(text, kind) {
      const node = el('div', { class: `toast ${kind || ''}`, text });
      $('toasts').replaceChildren(node);
      later('toast', () => node.remove(), 2200);
    },

    feed(text, kind) {
      const node = el('li', { class: kind || '', text });
      const list = $('feed');
      list.append(node);
      while (list.children.length > 4) list.firstChild.remove();
      setTimeout(() => node.remove(), 5000);
    },

    flash() {
      const node = $('flash');
      node.classList.remove('go');
      void node.offsetWidth;
      node.classList.add('go');
    },

    resetRound() {
      lastLives = null;
      hudKey = '';
      $('feed').replaceChildren();
      $('toasts').replaceChildren();
      $('banner').hidden = true;
    },

    futResults(room, myId) {
      $('again-wait').textContent = 'La sala volverá a abrirse en unos segundos…';
      const { score, shootout, winner } = room.final;
      const mine = room.results.find((r) => r.id === myId);
      $('results-title').textContent = winner === null ? 'Empate' : !mine ? `Ganan ${room.teams[winner]}` : mine.team === winner ? '¡Victoria!' : 'Derrota';
      $('results-sub').textContent = `${room.teams[0]} ${score[0]} - ${score[1]} ${room.teams[1]}${shootout ? ` · penaltis ${shootout[0]}-${shootout[1]}` : ''}`;
      $('ranking').replaceChildren(
        ...room.results.map((r) =>
          el('li', { class: `${r.id === myId ? 'me' : ''} p${r.place} team${r.team}` },
            el('span', { text: r.place }),
            el('img', { src: portrait(r.look), alt: '' }),
            el('b', { text: r.name }),
            el('em', { text: `⚽ ${r.goals}` }),
            el('small', { text: `${r.assists} asist.${r.out ? ' 🟥' : r.yellow ? ' 🟨' : ''}` }))),
      );
      const host = room.hostId === myId;
      $('again').hidden = !host;
      $('again-wait').hidden = host;
    },

    pongResults(room, myId) {
      const mine = room.results.find((r) => r.id === myId);
      const [winner, loser] = room.results;
      $('results-title').textContent = mine?.place === 1 ? '¡Has ganado!' : 'Has perdido';
      $('results-sub').textContent = `${winner.points} - ${loser.points} · jugada más larga: ${winner.best} golpes`;
      $('ranking').replaceChildren(
        ...room.results.map((r) =>
          el('li', { class: `${r.id === myId ? 'me' : ''} p${r.place}` },
            el('span', { text: r.place }),
            el('img', { src: portrait(r.look), alt: '' }),
            el('b', { text: r.name }),
            el('em', { text: `${r.points} pts` }),
            el('small', { text: r.place === 1 ? '🏆 Gana' : '' }))),
      );
      const host = room.hostId === myId;
      $('again').hidden = !host;
      $('again-wait').hidden = host;
      $('again-wait').textContent = 'Esperando a que el anfitrión pida la revancha…';
    },

    results(room, myId) {
      $('again-wait').textContent = 'La sala volverá a abrirse en unos segundos…';
      const war = room.game === 'war';
      const mine = room.results.find((r) => r.id === myId);
      const winner = room.results[0];
      let title = 'Fin de la partida';
      if (mine) {
        if (mine.eliminated) title = '¡Eliminado!';
        else if (mine.place === 1 && room.results.length > 1) title = '¡Has ganado!';
        else if (war) title = mine.place === 1 ? '¡Has ganado!' : `Puesto ${mine.place}`;
        else if (mine.time !== null) title = '¡Llegaste a la meta!';
        else title = `Puesto ${mine.place}`;
      }
      $('results-title').textContent = title;
      $('results-sub').textContent = winner && !winner.eliminated && room.results.length > 1 ? `🏆 Gana ${winner.name}` : war ? 'Nueva ronda, nueva guerra' : 'Nueva ronda, nuevo circuito';
      $('ranking').replaceChildren(
        ...room.results.map((r) =>
          el('li', { class: `${r.id === myId ? 'me' : ''} p${r.place}` },
            el('span', { text: r.place }),
            el('img', { src: portrait(r.look), alt: '' }),
            el('b', { text: r.name }),
            el('em', { text: war ? `👊 ${r.kos}` : r.time !== null ? `🏁 ${seconds(r.time)}` : r.eliminated ? `💀 ${Math.round(r.progress * 100)}%` : `${Math.round(r.progress * 100)}%` }),
            el('small', { text: `${r.falls} caída${r.falls === 1 ? '' : 's'}` }))),
      );
      const host = room.hostId === myId;
      $('again').hidden = !host;
      $('again-wait').hidden = host;
    },
  };
}
