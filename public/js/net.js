// Conexión WebSocket, reloj del servidor e interpolación de los demás jugadores.
const INTERP_DELAY = 140;

export function createNet(onMessage, onClose) {
  let ws = null;
  let offset = 0;
  let bestPing = Infinity;
  let pinger = null;
  const history = new Map();

  const send = (data) => {
    if (ws?.readyState === 1) ws.send(JSON.stringify(data));
  };
  const ping = () => send({ t: 'ping', c: Date.now() });

  function connect() {
    if (ws?.readyState === 1) return Promise.resolve();
    return new Promise((resolve, reject) => {
      // La versión de un solo archivo sustituye el WebSocket por una conexión entre navegadores.
      const Socket = globalThis.SkyPaulsSocket || WebSocket;
      const socket = new Socket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
      ws = socket;
      socket.onopen = () => {
        bestPing = Infinity;
        for (let i = 0; i < 5; i++) setTimeout(ping, i * 150);
        clearInterval(pinger);
        pinger = setInterval(ping, 3000);
        resolve();
      };
      socket.onerror = () => reject(new Error('No se pudo conectar con el servidor.'));
      socket.onclose = () => {
        if (ws !== socket) return;
        clearInterval(pinger);
        ws = null;
        onClose();
      };
      socket.onmessage = (event) => {
        const msg = JSON.parse(event.data);
        if (msg.t === 'pong') {
          const now = Date.now();
          const rtt = now - msg.c;
          // La muestra con menos latencia es la más fiable; va envejeciendo para adaptarse.
          if (rtt <= bestPing) {
            bestPing = rtt;
            offset = msg.s + rtt / 2 - now;
          } else bestPing *= 1.05;
          return;
        }
        if (msg.t === 'welcome') {
          offset = msg.now - Date.now();
          bestPing = Infinity;
        }
        if (msg.t === 'snap') {
          for (const [id, x, y, z, yaw, anim] of msg.players) {
            let list = history.get(id);
            if (!list) history.set(id, (list = []));
            list.push({ time: msg.now, x, y, z, yaw, anim });
            if (list.length > 20) list.shift();
          }
          // En FutPaul llegan además el balón y el marcador.
          if (msg.ball) {
            let list = history.get('ball');
            if (!list) history.set('ball', (list = []));
            const [x, y, z] = msg.ball;
            list.push({ time: msg.now, x, y, z, yaw: 0, anim: 0 });
            if (list.length > 20) list.shift();
            onMessage({ t: 'fut', state: msg.fut });
          }
          return;
        }
        onMessage(msg);
      };
    });
  }

  const serverNow = () => Date.now() + offset;

  function sample(id) {
    const list = history.get(id);
    if (!list?.length) return null;
    const time = serverNow() - INTERP_DELAY;
    let a = list[0];
    let b = list[list.length - 1];
    if (time >= b.time) return b;
    for (let i = list.length - 2; i >= 0; i--) {
      if (list[i].time <= time) {
        a = list[i];
        b = list[i + 1];
        break;
      }
    }
    const k = Math.max(0, Math.min(1, (time - a.time) / (b.time - a.time || 1)));
    // Reaparición: no interpolar a través del mapa.
    if (Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) > 8) return b;
    let turn = b.yaw - a.yaw;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k, yaw: a.yaw + turn * k, anim: b.anim };
  }

  return {
    connect,
    send,
    serverNow,
    sample,
    clearHistory: () => history.clear(),
  };
}
