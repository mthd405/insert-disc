# Noche de lluvia — 1994

Escena 3D en web. Punto de vista del conductor de un auto estacionado contra el cordón,
de noche, bajo la lluvia, en una ciudad que es Buenos Aires entre 1995 y 2005.
No pasa nada: estás quieto, escuchás un disco, y la ciudad sigue girando del otro lado del vidrio.

La interacción es sacar CDs de la guantera o del porta-CD de tela, mirarlos, abrirlos,
ponerlos en el stereo y escuchar música.

---

## Decisiones tomadas

| Tema | Decisión |
|---|---|
| Auto | Interior genérico de gama media argentina, 1994. Referencia: **Renault 19** |
| Volante | Izquierda |
| CDs | En **guantera** y en **porta-CD de tela** en la visera. Las dos cosas |
| Manos del conductor | No por ahora. Interacción por cursor |
| Cantidad de discos | 6 a 8 para arrancar, extensible |
| Música | Discos reales. Proyecto sin fines de lucro, decisión del autor |
| Plataforma | Desktop web. Mobile queda fuera de alcance por ahora |
| Cámara | Fija en el asiento. El mouse la mueve poco, con tope. Nunca se sale del auto |
| Progresión | Si te quedás escuchando, algo pasa por la calle. A definir |

## Por qué un Renault 19

Buscábamos "auto normal con nostalgia, 1994, ni lujoso ni destartalado". En Argentina de esos
años el escalón de clase media era Renault 19, Peugeot 405, Ford Escort, VW Gol.

El R19 gana porque su interior es **sobrio y muy reconocible sin ser identificable**: tablero
gris oscuro de una pieza con la curva sobre el instrumental, volante de dos rayos gordo,
consola central mínima, tapizado de tela gris jaspeada. Nadie va a decir "ese es un R19",
pero todos van a decir "ese auto lo conozco".

Un detalle que viene de las referencias del cliente: el stereo es un **Pioneer aftermarket**
metido en el hueco DIN, no un equipo de fábrica. Eso es lo más argentino de toda la escena y
justifica que el auto sea del 94 y el equipo de CD sea posterior.

## Qué hace que esto se vea real

La escena es **estática**: el auto no se mueve y la cámara está clavada en el asiento.
Eso nos deja hacer lo que un juego no puede.

1. **Iluminación horneada.** El interior se ilumina una vez en Blender Cycles y se guarda en
   un lightmap. En runtime solo se calculan las luces que de verdad cambian: los faros que
   pasan, el neón que parpadea, el display del stereo.
2. **La lluvia en el parabrisas es un pase de post-procesado**, no geometría. Se enmascara
   por profundidad: solo distorsiona los píxeles que están más allá del vidrio, nunca el
   interior del auto. Es el efecto que más vende la escena.
3. **El post-procesado es el 70% del look.** Bloom selectivo, aberración cromática leve en
   los bordes, grano, viñeta, profundidad de campo corta. Sin esto se ve a videojuego.
4. **El audio hace la mitad del trabajo.** La música pasa por un filtro que simula el parlante
   de la puerta de un auto viejo. Si la música suena limpia, se rompe toda la ilusión.

## Referencias y de dónde sale cada cosa

- **@yixiang6688 — colección de CDs interactiva.** Pipeline declarado por el autor: base mesh de
  Tripo AI refinada en Blender, Three.js para el render, pase de refracción propio para la tapa
  transparente, bordes biselados y rayones finos que enganchan la luz, shader WebGL custom para
  el arcoíris del reverso del disco, lomos de papel con tinta desvaída.
  De acá sale **todo el tratamiento de materiales de los CDs**.
- **@niorasa47 — Whiteout Polar Station.** Three.js, cámara en primera persona casi fija,
  clima hostil, corre en navegador. De acá sale **el enfoque de cámara restringida**.
- **@javpixel_art — "Attack!".** Referencia de *look* cinematográfico y del workflow
  clay → render. Es un video publicado en 4K60, no una demo interactiva: sirve como norte
  estético, no como objetivo de performance.

## Stack

- Vite + React 19 + TypeScript
- React Three Fiber 9 + drei 10 sobre three 0.187
- postprocessing 6 para la cadena de efectos y el pase de lluvia
- zustand para estado, gsap para animaciones de guantera y CDs
- Web Audio API nativa (sin Howler) para poder meter la cadena de filtros del parlante
- Blender para los assets definitivos. GLTF + Meshopt, texturas KTX2

## Estado actual

Geometría proxy procedural, con proporciones reales medidas. Todo lo que es forma está
pensado para ser reemplazado por GLTF sin tocar la lógica. Lo que ya es definitivo son los
shaders, la cámara, el audio y el sistema de CDs.

### Decisiones del cliente sobre el look

- **Arcoíris en el disco, solo el físico.** La referencia de @yixiang6688 lo tiene (es un
  shader WebGL aparte) y el cliente lo había descartado: quería iluminación realista, no
  efecto. Ese arcoíris pintado sigue en `shaders/iridescent.ts`, sin usar. En diciembre,
  después de ver thecurseofmonkeyisland.com, pidió el FÍSICO y sutil: la difracción de los
  surcos calculada con la ecuación de la rejilla (`shaders/difraccion.ts`). Aparece solo
  donde una luz fuerte pega en el ángulo justo, y el brillo se estira en rayos radiales
- **La cabina va oscura.** "Que no se vea tanto el auto". El plafón del techo es la
  única luz propia y se prende sola al buscar o mirar un disco
- **Lente de 35 mm.** Es el que ve parecido a un ojo humano. Antes había un 24 mm y
  por eso todo se veía deformado y encima
- **Afuera no se lee nada.** En las tres referencias la calle es un campo de manchones
  de luz. Eso se consigue con foco corto y bokeh grande, no modelando mejor la ciudad

### Funciona de punta a punta

- Cámara del conductor con topes y respiración. `G` abre la guantera, `V` baja la visera
- Guantera con 4 discos parados de canto, girados hacia el conductor para leer los lomos.
  Se abre con su lucecita, como la de verdad
- Visera con porta-CD de tela, 4 discos superpuestos como tejas
- Agarrar un disco, girarlo arrastrando con inercia, abrir la tapa, darlo vuelta y leer
  la contratapa con la lista de temas
- Meterlo en el equipo: enciende, arranca, el display LCD corre el título y el tiempo
- Ciudad en loop: autos que pasan y barren el interior con los faros, gente con paraguas,
  neones, faroles de sodio, asfalto mojado con reflejo
- Lluvia en el parabrisas enmascarada por profundidad, y lluvia cayendo afuera
- Lluvia sintetizada en tiempo real, sin sample ni loop audible

## Pipeline de Blender

Las piezas que tienen forma de verdad se modelan en Blender con **scripts de Python**
(`blender/`), no a mano y no por MCP. Se corre así:

```
"C:/Program Files/Blender Foundation/Blender 5.0/blender.exe" -b --factory-startup -noaudio   -P blender/jewel_case.py -- --out public/models/jewel-case.glb
```

Con `--preview ruta.png` en lugar de `--out` saca un **render clay**: todo gris mate con
tres luces. Es la forma honesta de juzgar una forma, porque con plástico transparente y
bokeh cualquier cosa parece bien. `--open 118` lo renderiza con la tapa abierta.

Por qué script y no el MCP de Blender:

- Queda **versionado en el repo**. El asset se reconstruye idéntico cuantas veces haga falta.
- Corre **headless**: no hay que tener Blender abierto, ni addon, ni puerto, ni acordarse
  de apretar Connect.
- Modela, bakea y exporta en la misma corrida.

El MCP serviría para otra cosa: toquetear una forma orgánica en vivo mirando el viewport,
y para bajar assets de Poly Haven. Para un objeto inyectado con cotas, el script gana.

Convención: se modela en **milímetros** (el bevel y el solver booleano se portan mal con
números de 0.0003) y se escala a metros en el export, con los ejes de Blender tal cual
(`export_yup=False`), porque la pieza ya está acostada en XY con el espesor en Z, que es
la convención que usa la escena.

Reparto: **Blender hace lo inyectado** (base, tapa, bandeja). **React hace lo plano**
(portada, contratapa, lomos, disco), porque son planos y anillos donde importa más el
control de las UV y el arte generado por código que la malla.

### Lo que sigue

1. **El interior sigue siendo blockout.** Es lo que más se nota. Hay que modelar en
   Blender el tablero con su capota, las rejillas con paletas, el instrumental, el
   volante y los paneles de puerta, y bakear AO
2. Meter el volante y el pilar A en el cuadro: en las referencias del cliente el
   interior ENCUADRA la toma y acá todavía no aparece
3. El sonido de los autos al pasar, con doppler
4. El limpiaparabrisas: una pasada deja el vidrio limpio y las gotas vuelven a juntarse
5. El easter egg: algo que pasa por la calle si te quedás escuchando

## Lo que falta de parte del cliente

- La lista de 6 a 8 discos
- Los archivos de audio y las tapas en JPG

Mientras tanto corre con 8 discos ficticios, tapas generadas proceduralmente y lluvia
sintetizada. El reloj de los temas corre igual sin audio, así que toda la mecánica se
puede probar y ajustar desde ahora.

## Cómo correrlo

```
npm install
npm run dev
```

`?raw=1` en la URL apaga todo el post-procesado: sirve para ver qué está pasando de verdad
en la escena cuando algo se ve mal. En desarrollo, `store` queda colgado de `window` para
llevar la escena a cualquier estado desde la consola.

## La cámara, resuelta

La posición la fijó el cliente en `CAR_MODEL_SANTI.blend` y el script la trae por la
misma cadena de transformación que al auto, así que si cambia la escala la cámara la
sigue sola. En coordenadas del modelo:

| | |
|---|---|
| posición | (1.8636, −0.8947, 2.0052) |
| rotación | (80.139°, 0°, 90°) XYZ |
| lente | 35 mm, sensor 36 mm |
| clip start | 1.44 (recorta el respaldo del asiento) |

Ya en el espacio de la escena, en metros:

| | |
|---|---|
| posición | (−0.3657, 0.7820, 0.9569) |
| mira a | (−0.3657, 0.6108, −0.0283) |
| arriba | (0, 0.985, −0.171) |
| clip start | 0.553 m |

El ojo queda a **78 cm** del piso, no a 1.12 m como estaba antes: este auto es un
deportivo con el techo a 95 cm y el asiento muy reclinado.

### Una trampa que costó caro

Blender tiene `to_track_quat('-Z', 'Y')` para apuntar una cámara, y es lo natural de
usar. Pero elige el "arriba" que más se parezca al eje que uno le nombra, y cuando la
dirección de vista se acerca a ese eje la elección se vuelve inestable: la toma sale
rotada, o directamente dada vuelta, y uno busca el error en la geometría. Teniendo los
vectores de adelante y arriba, armar la matriz a mano no deja nada librado a la
interpretación. Está en `render_clay(up=...)`.
