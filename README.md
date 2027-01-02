# ☁️ Sky Pauls

Parkour multijugador en primera persona en el cielo, hecho con Three.js.

## Cuatro juegos

Al abrir se elige entre **Sky Pauls** (el parkour), **Guerra** (todos contra todos en una arena), **KartPaul** (carreras de karts) y **PinPaung** (ping pong en el cielo, en tercera persona).

### Dificultad Superate (Sky Pauls y Guerra)

Un duelo contra **Tu Sombra**, un rival que estudia cómo juegas: dónde caes, qué ataques te tiran, si te acercas al borde, si te quedas quieto o atacas de frente. En cada partida aprende más y ataca por ahí. Si le ganas, sube de nivel; si pierdes, afloja un poco. Corre, salta y golpea igual que tú. Lo aprendido se guarda en tu navegador.

### KartPaul

Carreras de hasta 8 karts en pistas con rampas, huecos, peraltes y un rizo. El kart es un sólido con su masa y cuatro ruedas con suspensión: salta, puede caerse de la pista y volcar. En el PM se elige chasis, llantas, alerón, colores, dorsal, peso (130 a 260 kg), motor y gomas (estos tres cambian cómo se conduce).

| Tecla | Acción |
|---|---|
| W / S | Acelerar y frenar (marcha atrás) |
| A / D | Volante |
| Espacio | Freno de mano (derrape) |
| Shift | Boost: se carga derrapando y saltando |
| W / S en el aire | Bajar o levantar el morro |
| R | Volver al último control |
| F2 | Cámara trasera o de piloto |

Hay 13 pistas, a 1, 3 o 5 vueltas:

| Pista | Lo que tiene |
|---|---|
| Islas voladoras | Saltos y curvas peraltadas |
| El rizo mortal | Rizo vertical, un salto y una chicane |
| La gran caída | Subida larga y tres saltos hacia abajo |
| Anillo relámpago | Óvalo muy peraltado, pura velocidad |
| El ocho volador | Cruce con puente |
| La serpiente | Técnica: estrecha y con horquillas |
| Puerto de montaña | Sube en zigzag y baja con un salto |
| Estrella fugaz | Cinco puntas con lomas sin barandilla |
| Espiral al cielo | Dos vueltas en espiral hacia arriba |
| Glaciar | Hielo: el kart patina |
| Base lunar | Poca gravedad y saltos enormes |
| Rayuela | Cinco saltos cortos seguidos |
| La ratonera | La más técnica: chicanes, horquillas y tramos sin barandilla |

### Guerra

Tira a los demás de la plataforma con la patada y los poderes del parkour. Cada Paul tiene 3 vidas, la arena es más grande cuantos más jugadores haya y a los 40 segundos empieza a encogerse. Gana el último en pie.

### PinPaung

Contra el bot (sin internet) o contra otra persona con sala privada o partida rápida. A 6 u 11 puntos, con dos de ventaja.

| Tecla | Acción |
|---|---|
| A / D | Moverse a los lados |
| F | Sacar (con A o D eliges el lado) |
| S | Golpear |
| Espacio | Boost: corres más y el golpe es un smash |
| Esc | Menú |

Como en la Wii, manda el momento del golpe: pronto va a la izquierda, tarde a la derecha y muy desajustado se va fuera.
El aro amarillo se cierra sobre la diana justo cuando hay que pulsar S. A/D al golpear añade dirección y efecto.

## Jugar

Haz doble clic en **`index.html`** (Chrome o Edge). No hace falta instalar nada.

- **Con amigos:** uno pulsa "Crear sala privada" y les pasa el código; ellos abren su copia de
  `index.html` y pulsan "Unirse". "Partida rápida" entra en una sala pública.
- Las salas necesitan internet. El navegador de quien crea la sala hace de servidor (WebRTC, con el
  servicio gratuito de PeerJS para encontrarse): si cierra la pestaña, la sala termina. Algunas redes
  muy restrictivas (empresas, colegios) pueden bloquear la conexión.
- Sin internet, "Partida rápida" y "Crear sala" funcionan en solitario.

### Alternativa con servidor propio

Haz doble clic en **`JUGAR.bat`**. Se abre el navegador en `http://localhost:3000`.
Cierra la ventana negra para apagar el servidor.

`index.html` se genera a partir del código: tras cambiar algo, ejecuta `npm run build`.
Las indicaciones de abajo sobre red local y alojamiento son para esta alternativa.

## Contra bots, sin internet

En el menú, **"Jugar contra bots"**. En la sala eliges nivel, número de bots (0 a 11) y dificultad.

Los bots corren, saltan, patean y usan los poderes como tú y pesan lo mismo que el anfitrión. La dificultad
solo cambia sus reflejos, despistes, puntería y cada cuánto usan los poderes.

## Reglas

- Partidas de **4 minutos**, hasta 12 Pauls (personas y bots).
- **4 caídas y quedas eliminado**; después puedes mirar a los demás.
- Al caer reapareces en el último control.
- **Clic izquierdo: patada**, que empuja al otro Paul. No vale en la salida ni contra quien acaba de reaparecer.
- **Poderes** contra los demás, con recarga (no valen en la salida):
  - **Q, onda** (12 s): lanza a quienes estén a menos de 5 m.
  - **E, gancho** (10 s): arrastra hacia ti al Paul que apuntes (hasta 18 m).
  - **R, hielo** (14 s): congela 1,6 s al Paul que apuntes (hasta 24 m). Una patada rompe el hielo.
  - Quien recibe un poder queda protegido 5 s. El gancho y el hielo no se gastan si no hay nadie a tiro.
- Gana quien llega antes a la meta; si nadie llega, quien más lejos esté sin haber sido eliminado.

## Niveles

| Nivel | Contenido |
|---|---|
| Mixto | Parkour con tres caídas libres |
| Parkour | El recorrido más largo, sin caídas libres |
| Caída libre | Un solo salto de 1600 m: solo caes, esquivando cosas y pasando por aros |

En las caídas libres de Mixto apunta a la diana con WASD, esquiva los drones y usa Shift para caer en picado.

En el nivel **Caída libre** saltas de la isla y ya no paras hasta la meta:

- **Aros dorados:** turbo.
- **Muros rojos:** pasa por el agujero verde. Chocar cuesta una vida, igual que tocar una **mina**.
- **Aspas y drones:** te golpean y te frenan. **Viento:** te empuja de lado.
- Patada, onda, gancho y hielo funcionan en el aire: sirven para frenar a otros o tirarlos contra una mina.
- Hay cinco controles; al perder una vida reapareces en el último.

## PM (Paul Maker)

El Paul base es un muñeco sin ropa: cabeza grande, ojos y cuerpo. Tú decides el resto:

- **Colores** de cuerpo, ojos, pelo y accesorios, de cualquier tono (barras de color, intensidad y brillo).
- **Accesorios** opcionales: peinado, barba, gafas, cabeza y equipo.
- **Peso** (50 a 130 kg): el ligero corre más pero sale despedido; el pesado golpea y aguanta más,
  pero es más lento y rompe antes las plataformas frágiles.

## Controles

| Tecla | Acción |
|---|---|
| WASD / flechas | Moverse |
| Shift | Correr / picar en caída libre |
| Espacio (×2) | Saltar y doble salto |
| Ratón | Mirar |
| Clic izquierdo | Patada |
| F2 | Cambiar entre primera y tercera persona |
| F (en el aire) | Truco al azar: mortales, toneles o giro |
| Q / E / R | Onda / Gancho / Hielo |
| 1, 2, 3 | Gestos |
| Tab | Tabla de posiciones |
| Q / E | Cambiar de jugador al mirar |
| Esc | Pausa y ajustes |

Plataformas especiales: móviles, que se derrumban, trampolines, turbo y barras giratorias.

## Jugar con otras personas

**Misma red Wi-Fi:** la ventana del servidor muestra una dirección "En tu red local".
Los demás la abren en su navegador. Si Windows pregunta por el cortafuegos, permite el acceso
en redes privadas.

**Por internet:** hay que publicar el servidor en un alojamiento que admita Node.js y WebSockets
(por ejemplo Render, Railway o Fly.io). El proyecto incluye un `Dockerfile`, y el servidor usa
la variable `PORT`. Las salas viven en memoria, así que debe ejecutarse **una sola instancia**.

Con Docker:

```sh
docker compose up -d --build    # o: docker build -t pauls . && docker run -d -p 3000:3000 pauls
```

El juego queda en http://localhost:3000. Si hay un proxy delante, debe dejar pasar WebSocket en `/ws`.

Dentro de una sala, "Copiar enlace de invitación" lleva a tus amigos directamente a ella.

## Desarrollo

```
npm start      # servidor
npm test       # salas y reglas + un bot que verifica que 40 circuitos se pueden completar
```

| Carpeta | Contenido |
|---|---|
| `shared/` | Reglas, generador del circuito y física (los usan cliente, servidor y pruebas) |
| `server/` | Archivos estáticos y salas por WebSocket |
| `public/` | Interfaz, modelos 3D, sonido y juego |

El servidor controla el reloj, las vidas y el ranking, y descarta avances imposibles. El movimiento
lo calcula cada navegador, así que no está blindado contra alguien que modifique el juego a propósito.

## Limitaciones

- Se juega con teclado y ratón (no hay controles táctiles).
- Las patadas online dependen de la conexión: con mucha latencia pueden fallar.
