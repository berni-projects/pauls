// "Servidor" dentro del navegador: imita un WebSocket para que el juego no cambie.
// Quien crea la sala la ejecuta (Room) y los demás se conectan a su navegador por WebRTC (PeerJS).
import { Peer } from 'peerjs';
import { Room } from '../server/room.js';
import { PongRoom } from '../server/pong.js';
import { WarRoom } from '../server/war.js';
import { KartRoom } from '../server/kart.js';

const PREFIX = 'skypauls-v1-';
const PUBLIC_CODES = { sky: ['PUBA', 'PUBB', 'PUBC', 'PUBD', 'PUBE'], pong: ['PPNA', 'PPNB', 'PPNC', 'PPND', 'PPNE'], war: ['GRRA', 'GRRB', 'GRRC', 'GRRD', 'GRRE'], kart: ['KRTA', 'KRTB', 'KRTC', 'KRTD', 'KRTE'] };
const SILENCE_LIMIT = 15000;

// Reloj en un Worker: el anfitrión sigue enviando posiciones aunque cambie de pestaña.
const timers = (() => {
  try {
    const source = 'const t={};onmessage=e=>{const[id,ms]=e.data;if(ms)t[id]=setInterval(()=>postMessage(id),ms);else{clearInterval(t[id]);delete t[id]}}';
    const worker = new Worker(URL.createObjectURL(new Blob([source], { type: 'text/javascript' })));
    const callbacks = new Map();
    let next = 1;
    worker.onmessage = (e) => callbacks.get(e.data)?.();
    return {
      set(fn, ms) {
        const id = next++;
        callbacks.set(id, fn);
        worker.postMessage([id, ms]);
        return id;
      },
      clear(id) {
        callbacks.delete(id);
        worker.postMessage([id, 0]);
      },
    };
  } catch {
    return { set: (fn, ms) => setInterval(fn, ms), clear: (id) => clearInterval(id) };
  }
})();

function openPeer(id) {
  return new Promise((resolve, reject) => {
    const peer = id ? new Peer(id) : new Peer();
    const fail = (error) => {
      clearTimeout(timeout);
      peer.destroy();
      reject(error);
    };
    const timeout = setTimeout(() => fail({ type: 'network' }), 9000);
    peer.once('error', fail);
    peer.once('open', () => {
      clearTimeout(timeout);
      peer.off('error', fail);
      peer.on('error', () => {});
      // Si se corta el servicio de encuentro, reintenta para que puedan seguir entrando.
      peer.on('disconnected', () => setTimeout(() => !peer.destroyed && peer.reconnect(), 2000));
      resolve(peer);
    });
  });
}

function parse(raw) {
  if (typeof raw !== 'string' || raw.length > 20000) return null;
  try {
    const msg = JSON.parse(raw);
    return msg && typeof msg.t === 'string' ? msg : null;
  } catch {
    return null;
  }
}

function randomCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  return Array.from({ length: 4 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('');
}

class P2PSocket {
  readyState = 0;
  attempt = 0;
  peer = null;
  conn = null;
  room = null;
  player = null;
  watchdog = 0;

  constructor() {
    setTimeout(() => {
      this.readyState = 1;
      this.onopen?.();
    }, 0);
    addEventListener('pagehide', () => this.teardown());
  }

  emit(data) {
    const raw = typeof data === 'string' ? data : JSON.stringify(data);
    queueMicrotask(() => this.onmessage?.({ data: raw }));
  }

  send(raw) {
    const msg = JSON.parse(raw);
    if (msg.t === 'join') this.join(msg);
    else if (msg.t === 'leave') this.teardown();
    else if (this.room && this.player) this.room.handle(this.player, msg);
    else if (this.conn?.open) this.conn.send(raw);
    else if (msg.t === 'ping') this.emit({ t: 'pong', c: msg.c, s: Date.now() });
  }

  async join(msg) {
    this.teardown();
    const attempt = this.attempt;
    const stale = () => attempt !== this.attempt;
    this.emit({ t: 'status', message: 'Conectando…' });
    try {
      if (msg.mode === 'bots') {
        // Sin conexión: la sala vive solo en este navegador.
        this.startRoom('BOTS', false, msg);
        this.room.configure({ bots: 5 });
      } else if (msg.mode === 'create') await this.host(randomCode(), false, msg, stale);
      else if (msg.mode === 'code') {
        const result = await this.guest(String(msg.code || '').toUpperCase(), msg, stale);
        if (result === 'missing') this.emit({ t: 'error', message: 'No existe ninguna sala con ese código.' });
        else if (result === 'full') this.emit({ t: 'error', message: 'Esa sala está llena.' });
      } else await this.quick(msg, stale);
    } catch {
      if (stale()) return;
      // Sin internet: se puede jugar igualmente en solitario.
      if (msg.mode === 'code') this.emit({ t: 'error', message: 'No se pudo conectar. Revisa tu internet.' });
      else this.startRoom('SOLO', false, msg);
    }
  }

  async quick(msg, stale) {
    for (const code of PUBLIC_CODES[msg.game] ?? PUBLIC_CODES.sky) {
      let result = await this.guest(code, msg, stale);
      if (result === 'missing') {
        try {
          await this.host(code, true, msg, stale);
          return;
        } catch (error) {
          if (error.type !== 'unavailable-id') throw error;
          result = await this.guest(code, msg, stale);
        }
      }
      if (result === 'ok' || stale()) return;
    }
    await this.host(randomCode(), false, msg, stale);
  }

  startRoom(code, isPublic, msg) {
    const Kind = msg.game === 'pong' ? PongRoom : msg.game === 'war' ? WarRoom : msg.game === 'kart' ? KartRoom : Room;
    this.room = new Kind(code, isPublic, () => {}, {}, timers);
    this.nextId = 1;
    const local = { readyState: 1, send: (raw) => this.emit(raw) };
    this.player = this.room.add(this.nextId++, local, msg.name, msg.look);
  }

  async host(code, isPublic, msg, stale) {
    const peer = await openPeer(PREFIX + code);
    if (stale()) return peer.destroy();
    this.peer = peer;
    this.startRoom(code, isPublic, msg);
    peer.on('connection', (conn) => this.accept(conn));
  }

  accept(conn) {
    const room = this.room;
    let player = null;
    let seen = Date.now();
    let budget = 120;
    const ws = {
      get readyState() { return conn.open ? 1 : 3; },
      send: (raw) => conn.send(raw),
    };
    const drop = () => {
      timers.clear(guard);
      if (player && this.room === room) room.remove(player.id);
      player = null;
    };
    const guard = timers.set(() => {
      budget = 120;
      if (Date.now() - seen > SILENCE_LIMIT || this.room !== room) {
        drop();
        conn.close();
      }
    }, 1000);
    conn.on('data', (raw) => {
      seen = Date.now();
      const data = parse(raw);
      if (!data || --budget < 0 || this.room !== room) return;
      if (data.t === 'join') {
        if (player) return;
        if (room.full || (data.mode === 'quick' && room.phase !== 'lobby')) {
          conn.send(JSON.stringify({ t: 'busy', full: room.full }));
          return;
        }
        player = room.add(this.nextId++, ws, data.name, data.look);
      } else if (data.t === 'leave') drop();
      else if (player) room.handle(player, data);
      else if (data.t === 'ping') conn.send(JSON.stringify({ t: 'pong', c: data.c, s: Date.now() }));
    });
    conn.on('close', drop);
    conn.on('error', drop);
  }

  // Devuelve 'ok', 'missing' (no hay sala) o 'full' (no admite más). Lanza si no hay red.
  async guest(code, msg, stale) {
    const peer = await openPeer();
    if (stale()) {
      peer.destroy();
      return 'ok';
    }
    return new Promise((resolve, reject) => {
      const conn = peer.connect(PREFIX + code, { reliable: true, serialization: 'raw' });
      let joined = false;
      let seen = Date.now();
      const give = (result, error) => {
        clearTimeout(timeout);
        if (!joined) peer.destroy();
        if (error) reject(error);
        else resolve(result);
      };
      const timeout = setTimeout(() => give('missing'), 12000);
      peer.on('error', (error) => {
        if (joined) return;
        if (error.type === 'peer-unavailable') give('missing');
        else give(null, error);
      });
      conn.on('open', () => conn.send(JSON.stringify(msg)));
      conn.on('data', (raw) => {
        seen = Date.now();
        const data = parse(raw);
        if (!data) return;
        if (!joined) {
          if (data.t === 'busy') return give('full');
          if (stale()) return give('ok');
          joined = true;
          this.peer = peer;
          this.conn = conn;
          this.watchdog = timers.set(() => {
            if (Date.now() - seen > SILENCE_LIMIT) this.lost();
          }, 2000);
          give('ok');
        }
        if (this.conn === conn) this.emit(raw);
      });
      conn.on('close', () => {
        if (this.conn === conn) this.lost();
      });
    });
  }

  // El anfitrión se fue: el juego vuelve al menú.
  lost() {
    this.teardown();
    this.readyState = 3;
    this.onclose?.();
  }

  teardown() {
    this.attempt++;
    if (this.room) timers.clear(this.room.timer);
    if (this.watchdog) timers.clear(this.watchdog);
    this.watchdog = 0;
    const { peer, conn } = this;
    this.peer = this.conn = this.room = this.player = null;
    if (conn?.open) conn.send(JSON.stringify({ t: 'leave' }));
    // Deja salir el último mensaje antes de cerrar.
    if (peer) setTimeout(() => peer.destroy(), 100);
  }
}

globalThis.SkyPaulsSocket = P2PSocket;
