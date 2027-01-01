// Trucos en el aire: F hace uno al azar. Viajan a los demás dentro del byte de animación.
export const TRICK_SECONDS = 0.75;
export const LAND_RATE = 3; // al tocar el suelo, lo que falta del giro se completa así de rápido

// Cualquier truco menos el anterior, para que no se repita.
export function randomTrick(last, random = Math.random) {
  const options = [1, 2, 3, 4, 5].filter((kind) => kind !== last);
  return options[Math.floor(random() * options.length)];
}
export const TRICKS = [null, '¡Mortal adelante!', '¡Mortal atrás!', '¡Tonel izquierdo!', '¡Tonel derecho!', '¡Giro estrella!'];

// Avance de 0 a 1, suave al empezar y al terminar.
export const trickCurve = (time) => {
  const k = Math.min(1, Math.max(0, time / TRICK_SECONDS));
  // Arranca y frena con suavidad, sin dar un latigazo a mitad del giro.
  return k * 0.3 + k * k * (3 - 2 * k) * 0.7;
};

// Giro completo de cada truco en el instante `time`: cabeceo, alabeo y guiñada.
export function trickAngles(kind, time) {
  const turn = trickCurve(time) * Math.PI * 2;
  return {
    pitch: kind === 1 ? -turn : kind === 2 ? turn : 0,
    roll: kind === 3 ? turn : kind === 4 ? -turn : 0,
    yaw: kind === 5 ? turn : 0,
  };
}
