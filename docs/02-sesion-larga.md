# Sesión larga sin supervisión

No voy a estar por unas horas. Cuando vuelva quiero ver un producto armado de verdad, no otro blockout. Va a haber cosas para pulir, pero tiene que haber avanzado todo lo posible.

## Cómo trabajar: mirar, comparar, corregir
Yo no voy a estar para darte feedback, pero el feedback que te daría yo es el mismo que podés darte vos mirando la referencia. Así que en CADA paso, no solo al final:
1. Hacés el cambio.
2. Sacás captura.
3. La ponés al lado de docs/capturas/00-referencia-mood.png y te preguntás honestamente: ¿esto se parece a la foto? ¿Qué está mal? ¿Qué delata que es 3D? Lo escribís en docs/LOG.md.
4. Si todavía está lejos, volvés a iterar ese mismo paso antes de pasar al siguiente. No avances con algo que se ve mal.
No te conformes con "funciona". La pregunta es siempre si se ve como la foto. Si dudás entre dos caminos, probá los dos, compará las capturas contra la referencia y quedate con el que se acerca más; anotá por qué.

## Reglas de la sesión
- No termines el turno al cerrar una fase: seguí con la siguiente. Al terminar todas, entrá al loop de pulido (fase 6) y seguí iterando mientras la captura siga lejos de la referencia.
- No hay nadie para contestar preguntas. Las dudas se resuelven comparando contra la referencia, no adivinando.
- Commit después de cada fase y de cada ronda de pulido. Si algo se rompe y no lo arreglás en 20 minutos, volvé al último commit bueno y probá otro camino.
- Cada vez que termines algo, screenshot y comparalo contra docs/capturas/00-referencia-mood.png. Esa foto es la vara de ESTÉTICA y CALIDAD, no de encuadre.
- La cámara NO se mueve: es el punto de vista del conductor mirando de frente, como está ahora.
- La ciudad no se toca, salvo para dejarla más fuera de foco o más oscura.
- Guardá cada captura con número y nombre en docs/capturas/ para que yo vea la evolución al volver.
- Llevá docs/LOG.md: qué hiciste, qué decidiste, qué no funcionó, con la captura correspondiente.

## La vara (de la referencia)
- Interior casi negro: tablero, volante y consola en silueta, solo los cantos agarran luz.
- El parabrisas es lo más brillante del cuadro: gotas nítidas que refractan, luz roja que sangra, manchones de bokeh.
- Toda la luz del interior viene de afuera o de fuentes chicas (display, plafón, lucecita de la consola). Nada se ve "iluminado de estudio".
- Look de película: grano, halation en los rojos, sombras con un toque verde, negros que no son negro puro.
- Si una captura se ve a videojuego, Minecraft o Roblox, no está terminado.

## Fase 1. Consola central con los CDs
Ver docs/capturas/20-consola-blender.png. El compartimento ya existe detrás de la palanca, con la tapa apoyabrazos (la pieza resaltada en naranja).
1. Compartimento de 15 cm de ancho. CDs a escala real 142 x 125 x 10 mm, parados en fila, hundidos, mostrando solo la franja superior con el lomo. Si entran 19, van 19.
2. Hoy los CDs son bloques grises. Tienen que ser las cajas reales de JewelCase (acrílico, lomo de papel impreso, bisel con línea de luz), con el lomo legible desde la cámara.
3. Tapa apoyabrazos con bisagra de verdad: se abre con clic y con una tecla (C). Animación con peso, no lineal. Al abrir se prende una luz chica cálida adentro.
4. Hover sobre un CD: sube 15 a 20 mm con easing suave, se ilumina apenas el lomo y el HUD muestra título y artista. Al salir vuelve a su lugar. Que se pueda recorrer la fila con el mouse y se sienta táctil.
5. Clic: el CD sale de la fila y pasa a inspect con el flujo que ya existe. Al guardarlo vuelve a su hueco.
6. Sonido: clic de plástico al levantar, roce al sacar, golpe sordo de la tapa. Sintetizado o generado, como la lluvia.
Captura: consola cerrada, abierta, hover y CD sacado.

## Fase 2. Materiales del interior
- Plástico gris muy oscuro granulado: tablero, consola, puertas.
- Tela jaspeada gris oscura: asientos y techo.
- Goma negra mate: volante (con un leve brillo de uso donde van las manos) y burletes.
- Vidrio en parabrisas y laterales, sin escribir profundidad, compatible con la máscara de lluvia.
- Relojes del tablero: agujas y números legibles con luz verde tenue.
- Reusar los mapas de relieve que ya existen.
Captura de cada zona.

## Fase 3. Luz horneada
- Segundo UV sin solapes. Bake de lightmap + AO en Cycles con OptiX (3080) con las luces fijas: farol de sodio arriba a la izquierda y cartel rojo a la derecha.
- Cargar como lightMap / aoMap. Sacar hemisphereLight y ambientLight.
- Dinámicas solo: faros que pasan (tienen que barrer el interior y los cantos), display del equipo, plafón y luz de la consola.
- Exportar GLB con Meshopt.
Captura antes y después.

## Fase 4. Parabrisas y post
- Que el parabrisas mojado domine como en la referencia: más gotas finas, refracción de los rojos, manchones de bokeh grandes.
- Halation: bloom extra solo en rojos y naranjas, que sangre.
- Grade tipo película de noche (Cinestill 800T): sombras levemente verdes, rojos saturados, grano animado más presente.
- Limpiaparabrisas: una pasada cada tanto deja el vidrio limpio y las gotas vuelven a juntarse.
Captura comparada lado a lado con la referencia.

## Fase 5. Pulido de la interacción
- Guantera del tablero: sin cambios de contenido, pero que su apertura y su luz se sientan igual de bien que la consola.
- Display del equipo: al poner un CD, el texto corre como un LCD real, con el parpadeo.
- Verificar visera (V) y botones del equipo con la luz nueva.
- Créditos del modelo (CREDITS.md) visibles en el HUD o en una pantalla de créditos.

## Fase 6. Loop de pulido
Cada ronda:
1. Screenshot de las poses cabina, consola abierta con hover, inspect y equipo sonando.
2. Ponerlas al lado de 00-referencia-mood.png y escribir en el LOG las 3 diferencias más grandes con la referencia.
3. Arreglar la más grande de las tres.
4. Nueva captura. Si mejoró, commit. Si no, revertir y probar otro camino.
Seguí dando rondas mientras haya diferencias grandes con la referencia. Parar solo cuando lo que queda son detalles finos.

## Al final
Dejá en docs/LOG.md un resumen arriba de todo: qué quedó, las 4 mejores capturas, y lo que falta o no pudiste resolver.
