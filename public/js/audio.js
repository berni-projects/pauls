// Sonido y música sintetizados (sin archivos externos).
let ctx = null;
let master = null;
let musicGain = null;
let windGain = null;
let volume = 0.7;
let musicOn = true;
let step = 0;
let nextNote = 0;

export function unlock() {
  if (ctx) {
    ctx.resume();
    return;
  }
  ctx = new AudioContext();
  master = ctx.createGain();
  master.gain.value = volume;
  master.connect(ctx.destination);
  musicGain = ctx.createGain();
  musicGain.gain.value = musicOn ? 0.16 : 0;
  musicGain.connect(master);

  // Viento: ruido filtrado cuyo volumen sube al caer.
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 600;
  filter.Q.value = 0.7;
  windGain = ctx.createGain();
  windGain.gain.value = 0;
  source.connect(filter).connect(windGain).connect(master);
  source.start();

  nextNote = ctx.currentTime + 0.1;
  setInterval(schedule, 100);
}

function tone(freq, duration, { type = 'sine', gain = 0.2, to, delay = 0, bus = master, at } = {}) {
  if (!ctx) return;
  const t = at ?? ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, t + duration);
  env.gain.setValueAtTime(0.0001, t);
  env.gain.exponentialRampToValueAtTime(gain, t + 0.012);
  env.gain.exponentialRampToValueAtTime(0.0001, t + duration);
  osc.connect(env).connect(bus);
  osc.start(t);
  osc.stop(t + duration + 0.05);
}

const CHORDS = [[0, 4, 7, 12], [-3, 0, 4, 9], [-7, -3, 0, 5], [-5, -1, 2, 7]];
const MELODY = [0, 2, 1, 3, 2, 1, 3, 2];
const hz = (semi) => 261.63 * 2 ** (semi / 12);

function schedule() {
  if (!ctx || ctx.state !== 'running') return;
  const beat = 0.22;
  if (nextNote < ctx.currentTime) nextNote = ctx.currentTime + 0.05;
  while (nextNote < ctx.currentTime + 0.3) {
    const chord = CHORDS[Math.floor(step / 8) % CHORDS.length];
    const i = step % 8;
    tone(hz(chord[MELODY[i]] + 12), beat * 1.6, { type: 'triangle', gain: 0.22, at: nextNote, bus: musicGain });
    if (i % 4 === 0) tone(hz(chord[0] - 12), beat * 3.6, { type: 'sine', gain: 0.55, at: nextNote, bus: musicGain });
    if (i % 2 === 1) tone(4200, 0.03, { type: 'square', gain: 0.03, at: nextNote, bus: musicGain });
    nextNote += beat;
    step++;
  }
}

export const sfx = {
  jump: () => tone(300, 0.18, { to: 620, type: 'square', gain: 0.07 }),
  djump: () => { tone(480, 0.16, { to: 960, type: 'square', gain: 0.07 }); tone(720, 0.16, { to: 1300, delay: 0.05, gain: 0.08 }); },
  land: (k = 1) => tone(150, 0.12, { to: 60, gain: 0.12 + Math.min(0.2, k * 0.01) }),
  step: () => tone(110 + Math.random() * 30, 0.06, { to: 60, type: 'triangle', gain: 0.09 }),
  bounce: () => { tone(160, 0.45, { to: 900, gain: 0.25 }); tone(240, 0.35, { to: 1200, delay: 0.04, type: 'triangle', gain: 0.12 }); },
  boost: () => tone(200, 0.55, { to: 1500, type: 'sawtooth', gain: 0.09 }),
  crumble: () => { for (let i = 0; i < 6; i++) tone(90 + Math.random() * 90, 0.1, { type: 'sawtooth', gain: 0.07, delay: i * 0.11 }); },
  hit: () => { tone(220, 0.3, { to: 50, type: 'sawtooth', gain: 0.25 }); tone(900, 0.1, { to: 200, type: 'square', gain: 0.08 }); },
  fall: () => tone(700, 0.9, { to: 90, type: 'triangle', gain: 0.22 }),
  eliminated: () => [392, 330, 262, 196].forEach((f, i) => tone(f, 0.45, { delay: i * 0.22, type: 'sawtooth', gain: 0.1 })),
  checkpoint: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.35, { delay: i * 0.08, type: 'triangle', gain: 0.22 })),
  finish: () => [523, 523, 523, 659, 784, 659, 784, 1047].forEach((f, i) => tone(f, 0.3, { delay: i * 0.13, type: 'square', gain: 0.09 })),
  beep: () => tone(520, 0.18, { type: 'square', gain: 0.1 }),
  go: () => tone(1040, 0.5, { type: 'square', gain: 0.12 }),
  whistle: () => [0, 0.16].forEach((delay) => { tone(2350, 0.14, { type: 'square', gain: 0.07, delay }); tone(2480, 0.14, { type: 'square', gain: 0.05, delay }); }),
  cheer: () => { for (let i = 0; i < 40; i++) tone(300 + Math.random() * 500, 0.5, { to: 500 + Math.random() * 500, type: 'sawtooth', gain: 0.012, delay: Math.random() * 1.2 }); },
  click: () => tone(660, 0.07, { to: 880, gain: 0.12 }),
  emote: () => tone(880, 0.2, { to: 1320, gain: 0.1 }),
  kick: () => tone(420, 0.16, { to: 90, type: 'sawtooth', gain: 0.1 }),
  onda: () => { tone(90, 0.5, { to: 35, gain: 0.4 }); tone(200, 0.35, { to: 900, type: 'triangle', gain: 0.14 }); },
  gancho: () => { tone(1100, 0.25, { to: 300, type: 'square', gain: 0.08 }); tone(300, 0.3, { to: 700, delay: 0.15, type: 'sawtooth', gain: 0.08 }); },
  hielo: () => [1568, 2093, 2637, 3136].forEach((f, i) => tone(f, 0.25, { delay: i * 0.05, type: 'triangle', gain: 0.1 })),
  pock: (perfect) => { tone(perfect ? 880 : 640, 0.07, { to: perfect ? 700 : 480, type: 'square', gain: 0.16 }); if (perfect) tone(1760, 0.2, { delay: 0.04, type: 'triangle', gain: 0.14 }); },
  table: () => tone(330, 0.05, { to: 250, type: 'triangle', gain: 0.2 }),
  swish: () => tone(900, 0.09, { to: 300, type: 'sine', gain: 0.05 }),
  smash: () => { tone(160, 0.35, { to: 40, type: 'sawtooth', gain: 0.3 }); tone(1200, 0.25, { to: 200, type: 'square', gain: 0.1 }); },
  thud: () => { tone(130, 0.2, { to: 45, gain: 0.35 }); tone(700, 0.05, { to: 200, type: 'square', gain: 0.06 }); },
};

// Motor del kart: dos osciladores que suben de vueltas por marchas, y el chirrido al derrapar.
let engine = null;
export function setEngine(speed, load, skid) {
  if (!ctx) return;
  if (!engine) {
    if (!load) return;
    const make = (type, freq) => {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = freq;
      return osc;
    };
    const low = make('sawtooth', 50);
    const high = make('square', 100);
    const squeal = make('triangle', 900);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    const gain = ctx.createGain();
    const skidGain = ctx.createGain();
    gain.gain.value = skidGain.gain.value = 0;
    low.connect(filter);
    high.connect(filter);
    filter.connect(gain).connect(master);
    squeal.connect(skidGain).connect(master);
    low.start();
    high.start();
    squeal.start();
    engine = { low, high, squeal, filter, gain, skidGain };
  }
  const t = ctx.currentTime;
  const gears = Math.min(3.999, speed * 4);
  const revs = speed < 0.02 ? 0 : (gears % 1) * 0.6 + Math.floor(gears) * 0.18;
  const freq = 48 + revs * 120;
  engine.low.frequency.setTargetAtTime(freq, t, 0.04);
  engine.high.frequency.setTargetAtTime(freq * 2.02, t, 0.04);
  engine.filter.frequency.setTargetAtTime(500 + load * 900 + revs * 700, t, 0.05);
  engine.gain.gain.setTargetAtTime(load ? 0.035 + load * 0.035 : 0, t, 0.08);
  engine.squeal.frequency.setTargetAtTime(820 + Math.random() * 180, t, 0.02);
  engine.skidGain.gain.setTargetAtTime(skid * 0.045, t, 0.05);
}

export function setWind(amount) {
  if (windGain) windGain.gain.setTargetAtTime(amount * 0.5, ctx.currentTime, 0.12);
}

export function setVolume(v) {
  volume = v;
  if (master) master.gain.value = v;
}

export function setMusic(on) {
  musicOn = on;
  if (musicGain) musicGain.gain.value = on ? 0.16 : 0;
}
