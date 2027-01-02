// Escenario 3D del menú (personalizar), la sala de espera y el podio.
import * as THREE from 'three';
import { createPaul, makeLabel, toon } from './paul.js';
import { createSky, createClouds, createBalloon } from './sky.js';
import { buildPlatform } from './world.js';
import { buildKart } from './kartmodel.js';

export function createStage() {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.1, 1500);
  const sky = createSky(scene);

  const island = (x, y, z, w, l, section, i) => {
    const node = buildPlatform({ i, type: 'checkpoint', x, y, z, w, l, h: 1.6, yaw: 0, section }, 42);
    scene.add(node);
    return node;
  };
  island(0, 0, 0, 11, 9, 0, 3);
  island(-19, -3, -20, 7, 7, 1, 4);
  island(22, 1, -30, 9, 8, 3, 5);
  island(6, -7, -38, 6, 6, 2, 6);
  const clouds = createClouds(500, 200);
  clouds.position.z = 200;
  scene.add(clouds);
  const balloons = [createBalloon('#ff5a6e', '#ffffff'), createBalloon('#4a7dff', '#ffd43b')];
  balloons[0].position.set(-16, 7, -34);
  balloons[1].position.set(18, 10, -46);
  scene.add(...balloons);

  const props = new THREE.Group();
  scene.add(props);
  let actors = [];
  let mode = 'menu';
  let time = 0;
  let spin = 0;
  let dragging = false;
  let key = '';
  let garage = null; // el kart que se está personalizando

  addEventListener('pointerdown', (e) => { dragging = mode === 'menu' && e.target.id === 'game'; });
  addEventListener('pointerup', () => { dragging = false; });
  addEventListener('pointermove', (e) => { if (dragging) spin += e.movementX * 0.01; });

  function clear() {
    for (const a of actors) {
      scene.remove(a.paul.group);
      a.paul.dispose();
      a.label?.userData.dispose();
    }
    actors = [];
    if (garage) {
      scene.remove(garage.group);
      garage.dispose();
      garage = null;
    }
    for (const child of [...props.children]) {
      props.remove(child);
      child.userData.dispose?.();
    }
  }

  function actor(look, x, y, z, { name, emote = 0, color } = {}) {
    const paul = createPaul(look);
    paul.group.position.set(x, y, z);
    paul.group.rotation.y = Math.PI; // de cara a la cámara (+Z)
    let label = null;
    if (name) {
      label = makeLabel(name, color);
      label.position.y = 2.15;
      paul.group.add(label);
    }
    scene.add(paul.group);
    actors.push({ paul, label, emote, offset: Math.random() * 6, baseEmote: emote });
  }

  return {
    scene,
    camera,
    showMenu(look, kart = false) {
      const next = 'menu' + kart + JSON.stringify(look);
      mode = 'menu';
      if (next === key) return;
      key = next;
      clear();
      const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1, 0.3, 40), toon('#7b6cff'));
      pedestal.position.y = 0.15;
      pedestal.receiveShadow = true;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.045, 8, 60), toon('#ffd43b', { emissive: '#7a5200' }));
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.3;
      props.add(pedestal, ring);
      if (!kart) return actor(look, 0, 0.3, 0);
      pedestal.scale.set(1.5, 1, 1.5);
      ring.scale.set(1.5, 1.5, 1);
      garage = buildKart(look);
      garage.pose([0.063, 0.063, 0.063, 0.063], 0.25, 0, false, 0);
      garage.group.position.y = 0.73;
      return scene.add(garage.group);
    },
    showLobby(players, myId) {
      const next = 'lobby' + JSON.stringify(players.map((p) => [p.id, p.name, p.look]));
      mode = 'lobby';
      if (next === key) return;
      key = next;
      clear();
      const perRow = 6;
      players.forEach((p, i) => {
        const row = Math.floor(i / perRow);
        const count = Math.min(perRow, players.length - row * perRow);
        const x = ((i % perRow) - (count - 1) / 2) * 1.45;
        actor(p.look, x, 0, 0.8 - row * 1.8, { name: p.name, color: p.id === myId ? '#ffe66d' : '#ffffff' });
      });
    },
    showPodium(results) {
      const next = 'podium' + JSON.stringify(results);
      mode = 'podium';
      if (next === key) return;
      key = next;
      clear();
      const spots = [[0, 1.1, '#ffd43b'], [-1.6, 0.75, '#cfd8ec'], [1.6, 0.5, '#f2a25c']];
      spots.forEach(([x, h, color], i) => {
        const block = new THREE.Mesh(new THREE.BoxGeometry(1.45, h, 1.3), toon(color));
        block.position.set(x, h / 2, 0);
        block.castShadow = block.receiveShadow = true;
        const number = makeLabel(String(i + 1), '#ffffff', 1.5);
        number.position.set(x, h / 2, 0.8);
        props.add(block, number);
        number.userData.dispose && (number.userData.owned = true);
        const r = results[i];
        if (r) actor(r.look, x, h, 0, { name: r.name, emote: r.eliminated ? 0 : i === 0 ? 3 : i === 1 ? 2 : 1 });
      });
      results.slice(3, 9).forEach((r, i) => actor(r.look, (i - (Math.min(results.length, 9) - 4) / 2) * 1.2, 0, 2.2, { name: r.name }));
    },
    emote(index, e) {
      const a = actors[index];
      if (a) { a.emote = e; a.until = time + 2.5; }
    },
    update(dt) {
      time += dt;
      for (const a of actors) {
        if (a.until && time > a.until) { a.emote = a.baseEmote; a.until = 0; }
        let e = a.emote;
        if (mode !== 'podium' && !e && (time + a.offset) % 9 < 1.6) e = 1;
        a.paul.update(dt, { emote: e });
      }
      const wide = innerWidth > 860;
      const aspect = innerWidth / innerHeight;
      if (mode === 'menu') {
        if (garage) garage.group.rotation.y = Math.PI * 0.8 + spin + Math.sin(time * 0.5) * 0.25;
        if (actors[0]) actors[0].paul.group.rotation.y = Math.PI + spin + Math.sin(time * 0.5) * 0.35;
        camera.position.set(0, garage ? 2.3 : 1.6, wide ? 4.7 : 6.6);
        camera.lookAt(0, garage ? 0.75 : 1.18, 0);
        // Desplaza el encuadre para dejar sitio al panel de la derecha.
        camera.setViewOffset(innerWidth, innerHeight, wide ? innerWidth * 0.14 : 0, wide ? 0 : innerHeight * 0.22, innerWidth, innerHeight);
      } else {
        const podium = mode === 'podium';
        const distance = Math.max(podium ? 8.5 : 8, 10.5 / aspect);
        camera.position.set(Math.sin(time * 0.2) * 0.5, podium ? 3 : 3.1, distance);
        camera.lookAt(0, podium ? 1.6 : 1.05, 0);
        camera.setViewOffset(innerWidth, innerHeight, wide ? innerWidth * 0.15 : 0, wide ? 0 : innerHeight * 0.2, innerWidth, innerHeight);
      }
      balloons.forEach((b, i) => { b.position.y += Math.sin(time * 0.6 + i * 2) * dt * 0.5; });
      sky.update(dt, new THREE.Vector3());
    },
    resize() {
      camera.aspect = innerWidth / innerHeight;
      camera.updateProjectionMatrix();
    },
  };
}
