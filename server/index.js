// Servidor HTTP (archivos estáticos) + WebSocket (salas).
import http from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { Room } from './room.js';
import { PongRoom } from './pong.js';
import { WarRoom } from './war.js';
import { KartRoom } from './kart.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MOUNTS = [
  ['/vendor/three/build/', path.join(root, 'node_modules/three/build')],
  ['/vendor/three/addons/', path.join(root, 'node_modules/three/examples/jsm')],
  ['/shared/', path.join(root, 'shared')],
  ['/', path.join(root, 'public')],
];
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

function serve(req, res) {
  let url;
  try {
    url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  } catch {
    res.writeHead(400).end();
    return;
  }
  if (url === '/health') {
    res.writeHead(200).end('ok');
    return;
  }
  const [prefix, dir] = MOUNTS.find(([p]) => url.startsWith(p));
  const file = path.join(dir, url.slice(prefix.length) || 'index.html');
  // Impide salir de la carpeta publicada.
  if (file !== dir && !file.startsWith(dir + path.sep)) {
    res.writeHead(403).end();
    return;
  }
  let stat;
  try {
    stat = statSync(file);
  } catch {
    stat = null;
  }
  if (!stat?.isFile()) {
    res.writeHead(404).end('No encontrado');
    return;
  }
  res.writeHead(200, {
    'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream',
    'Content-Length': stat.size,
    'Cache-Control': 'no-cache',
    'X-Content-Type-Options': 'nosniff',
  });
  createReadStream(file).pipe(res);
}

export function startServer({ port = 3000, rules = {} } = {}) {
  const rooms = new Map();
  let nextId = 1;
  const server = http.createServer(serve);
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 4096 });

  const newCode = () => {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    let code;
    do code = Array.from({ length: 4 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('');
    while (rooms.has(code));
    return code;
  };
  const createRoom = (isPublic, game) => {
    const Kind = game === 'pong' ? PongRoom : game === 'war' ? WarRoom : game === 'kart' ? KartRoom : Room;
    const room = new Kind(newCode(), isPublic, (r) => rooms.delete(r.code), rules);
    rooms.set(room.code, room);
    return room;
  };

  wss.on('connection', (ws) => {
    let room = null;
    let player = null;
    let budget = 120;
    const refill = setInterval(() => { budget = 120; }, 1000);
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });
    ws.on('error', () => ws.terminate());

    const fail = (message) => ws.send(JSON.stringify({ t: 'error', message }));
    const leave = () => {
      if (room && player) room.remove(player.id);
      room = null;
      player = null;
    };

    ws.on('message', (raw) => {
      if (--budget < 0) return;
      let msg;
      try {
        msg = JSON.parse(raw);
      } catch {
        return;
      }
      if (!msg || typeof msg.t !== 'string') return;

      if (msg.t === 'join') {
        leave();
        let target;
        if (msg.mode === 'create' || msg.mode === 'bots') target = createRoom(false, msg.game);
        else if (msg.mode === 'code') {
          target = rooms.get(String(msg.code || '').toUpperCase());
          if (!target) return fail('No existe ninguna sala con ese código.');
          if (target.full) return fail('Esa sala está llena.');
        } else {
          target = [...rooms.values()].find((r) => r.isPublic && !r.full && r.phase === 'lobby' && (r.game ?? 'sky') === (msg.game ?? 'sky')) || createRoom(true, msg.game);
        }
        room = target;
        player = room.add(nextId++, ws, msg.name, msg.look);
        if (msg.mode === 'bots') room.configure({ bots: 5 });
      } else if (msg.t === 'leave') {
        leave();
      } else if (msg.t === 'ping' && !player) {
        ws.send(JSON.stringify({ t: 'pong', c: msg.c, s: Date.now() }));
      } else if (room && player) {
        room.handle(player, msg);
      }
    });

    ws.on('close', () => {
      clearInterval(refill);
      leave();
    });
  });

  // Elimina conexiones caídas.
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.isAlive) {
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      ws.ping();
    }
  }, 15000);

  const close = () =>
    new Promise((resolve) => {
      clearInterval(heartbeat);
      for (const ws of wss.clients) ws.terminate();
      for (const room of rooms.values()) clearInterval(room.timer);
      wss.close();
      server.close(resolve);
    });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, () => resolve({ server, rooms, close, port: server.address().port }));
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 3000;
  startServer({ port }).then(({ close }) => {
    // Dentro de un contenedor Node es el proceso 1: hay que apagarse al recibir la señal.
    for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => close().then(() => process.exit(0)));
    console.log('\n  SKY PAULS en marcha');
    console.log(`  En este equipo:   http://localhost:${port}`);
    for (const list of Object.values(networkInterfaces())) {
      for (const net of list || []) {
        if (net.family === 'IPv4' && !net.internal) console.log(`  En tu red local:  http://${net.address}:${port}`);
      }
    }
    console.log('\n  Cierra esta ventana para apagar el servidor.\n');
  }).catch((error) => {
    console.error(error.code === 'EADDRINUSE' ? `El puerto ${port} está ocupado.` : error);
    process.exit(1);
  });
}
