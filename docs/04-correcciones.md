# Correcciones, ronda 3

Leé esto entero antes de tocar nada. Son mis correcciones después de probar la escena, más observaciones sobre las capturas Z0, C0, G1 y F2.

Estado: vamos por buen camino (el tono de la luz, el entorno con las luces nuevas, el hover de los CDs, el doble clic para abrir la caja y la fluidez general están bien), pero todavía se ve como un videojuego de 2005. Texturas planas y sin intención, el auto demasiado negro, poca lectura de forma. Esta ronda es para un salto grande de calidad: nitidez, texturas e iluminación de render realista.

## Método (igual que antes, con un agregado)
- En cada punto: captura, compararla contra las referencias, anotar en docs/LOG.md qué sigue mal y volver a iterar hasta que esté bien. Commit por punto. Si algo se rompe, volver al último commit bueno.
- No hay nadie para contestar preguntas. No termines el turno al cerrar un bloque. Al terminar todos, seguí con rondas de pulido mientras la captura siga lejos de las referencias.
- AGREGADO, la vara objetiva: renderizá en Blender Cycles la toma de cabina con la misma cámara, el mismo modelo y las mismas luces que la escena web (como hice yo en 02-referencia-luz-blender.png). Guardala como docs/capturas/R0-cycles-cabina.png. A partir de ahí, en cada ronda poné lado a lado la escena web con ?raw=1 y ese render de Cycles. La web tiene que acercarse al Cycles en lectura de forma, rim lights, sombras de contacto y materiales. Es la forma de saber, sin mí, si el salto de calidad está ocurriendo.

## Referencias
- 00-referencia-mood.png: mood, película, lluvia.
- 01-referencia-nitidez.png: nitidez, luz y ambiente (no sus colores).
- 02-referencia-luz-blender.png: así se tiene que leer la forma del interior sin post.
- R0-cycles-cabina.png: la que generás vos (ver arriba).

NO tocar: la geometría del auto (salvo lo que se pide abajo), los colores generales, el movimiento de cámara con el mouse, el hover de los CDs, el doble clic que abre la caja, las luces actuales del entorno (después las cambio yo).

## Bloque A. Salto de calidad en materiales (lo más importante)
Hoy los materiales son procedurales: grano tipo cáscara de naranja, un solo color marrón para todo, sin variación de brillo. Eso es lo que lo hace ver a 2005.
1. Reemplazar los mapas procedurales por sets PBR reales CC0 (albedo, normal, roughness, AO) de Poly Haven o ambientCG, bajados y versionados en el repo: cuero liso con poro fino (butacas, apoyabrazos, volante), plástico soft-touch casi liso (tablero, consola, puertas), tela del techo, alfombra. Créditos en CREDITS.md si alguno lo pide.
2. Variación de roughness en todo: zonas más gastadas y brillantes donde se toca (aro del volante, palanca, borde del apoyabrazos), más mate en el resto. Un material sin variación de roughness se lee a plástico de juego.
3. El auto está demasiado negro y no se entiende. Subir el albedo a valores reales: el plástico negro de un auto es gris muy oscuro (albedo ~0,04 a 0,06), no negro absoluto. Que se lea la diferencia entre cuero, plástico y tela por cómo responden a la luz.
4. Relieve fino y sutil. Si se ve el patrón, está mal.

## Bloque B. Iluminación: rim lights y forma
1. Rim lights coherentes en todo el interior, como el que ya tiene el volante (ese está bien). En especial la curva superior del tablero, la capota de los relojes, el borde de la consola, los marcos de las rejillas, el apoyabrazos y las puertas: una línea finita de luz donde la superficie curva mira hacia la calle.
2. La forma de lograrlo: reflejos especulares de fuentes grandes. El environment de la cabina tiene que tener paneles brillantes alargados donde están el parabrisas y los vidrios laterales (como los Lightformers de inspect, pero tenues), así cada curva del interior refleja una franja de luz. Sumar RectAreaLight del lado de afuera de los vidrios si hace falta.
3. Sombras de contacto y AO en tiempo real fino (N8AO o similar), además del horneado. Que los objetos se apoyen y las uniones entre piezas se lean.
4. Lightmap horneado más fino: subir a 2048 por zona con denoise, incluyendo la luz de las fuentes del entorno actual.
5. Comparar contra R0-cycles-cabina.png en cada paso.

## Bloque C. Vidrios
1. Todavía se entiende como un solo vidrio. Tiene que haber tres vidrios claramente separados: parabrisas frontal, lateral izquierdo y lateral derecho, cada uno calzado en su abertura, con el borde legible por luz y por la serigrafía negra del perímetro.
2. Shaders distintos por vidrio, porque la física es distinta:
   - Parabrisas: inclinado. Las gotas golpean de frente: impactos que estallan, gotas que se asientan y se juntan, poco escurrimiento.
   - Laterales: casi a 90°. El agua escurre mucho: hilos que bajan en diagonal empujados por el viento, gotas que se juntan y caen rápido.
3. Las gotas se ven feas. Hoy, a 9 mm de radio, se leen como ruido. Usar una técnica de gota real: normal map de gotas animado (flipbook o simulación en textura, estilo Heartfelt de BigWings) sobre la coordenada del vidrio, donde cada gota refracta el fondo desenfocado invertido y tiene su propio punto de brillo especular nítido. Las gotas siempre nítidas aunque el fondo esté deshecho.
4. "Los parabrisas se van para abajo": revisar qué es lo que se hunde (los limpiaparabrisas o el vidrio) y corregirlo para que quede en su lugar.

## Bloque D. Radio
1. Está descentrada. Tiene que ir EXACTAMENTE donde está la radio original del modelo (marcada en celeste en 03-radio-a-reemplazar.png: a la derecha de las rejillas centrales, debajo de los tres relojes). Medir el bounding box de la radio original con script, ocultarla y encastrar la nueva en ese mismo volumen.
2. Misma nitidez que en 01-referencia-nitidez.png: botones y display legibles.

## Bloque E. Consola, apoyabrazos y descubrimiento
1. Correr el apoyabrazos (y el compartimento) hacia atrás, sobre el mismo eje central del auto, para que quede más alineado con el conductor.
2. Cursor con texto que sigue al mouse, estilo basement.studio (https://basement.studio/, mirarlo en el navegador antes de hacerlo): una etiqueta chica al lado del cursor, que lo sigue con un leve retraso y aparece solo sobre lo interactivo. Todo en INGLÉS. La secuencia:
   - Sobre el apoyabrazos: "Open the armrest"
   - Sobre un CD de la fila: "Pick up a CD"
   - Con la caja en la mano: "Double click to open"
   - Caja abierta, sobre el disco: "Double click to play"
   - Caja abierta, sobre la tapa: "Double click to close"
   - Con el disco en la mano, sobre la radio: "Drop it in"
   Hoy no se entiende dónde están los CDs: esto lo resuelve. Tipografía y estilo coherentes con el resto del HUD. Todo el texto de la interfaz pasa a inglés.
3. Glitter: los CDs parpadean al mover la cámara. Es aliasing especular en los biseles finos. Aplicar anti-aliasing especular (subir roughness según la curvatura o la derivada de la normal) y/o TAA. Quietos tienen que verse como ahora, que está muy bien.

## Bloque F. Trabas en las transiciones (siguen)
Se traba al abrir el apoyabrazos, al abrir un CD y al guardarlo.
1. Medir de verdad: usar el Performance de Chrome DevTools o loguear el tiempo de cada frame en las transiciones para encontrar qué tarda. No adivinar.
2. Precalentar todo al cargar: renderizar una vez cada pose y cada estado (consola abierta, caja abierta, disco afuera, disco en la radio) fuera de pantalla para que se compilen shaders y se suban texturas antes de que el usuario las use.
3. Criterio: ningún frame de más de 33 ms en una transición.

## Bloque G. El CD en la mano
Vara: los CDs de 01-referencia-nitidez.png.
1. Nítido entero: sin motion blur, sin desenfoque y sin refracción en el acrílico. En inspect el foco va sobre el CD y el motion blur se apaga.
2. Siguen los brillos excesivos: limitar el especular y los Lightformers. El CD nunca es lo más brillante del cuadro.
3. La textura de la caja parece revoque (radial más líneas). Reemplazarla por mapas reales de imperfecciones CC0 (scratches, smudges, dust, huellas) en el roughness, sutiles.
4. Caja abierta: falta el papel. El librito de tapa va del lado de la tapa y la contratapa/inlay bajo la bandeja, los dos visibles a través del acrílico. Hoy esa parte se ve transparente y no coincide.
5. Doble clic sobre la tapa abierta: cierra la caja. Doble clic sobre el disco: lo agarra.
6. El disco agarrado siempre se dibuja delante de la caja, nunca la atraviesa: acercarlo hacia la cámara al sacarlo.
7. Llevando el disco hacia la radio se vuelve a abrir el apoyabrazos y se buguea. Mientras tenés un disco en la mano, se desactivan todas las demás interacciones salvo la ranura de la radio. Al acercarlo a la ranura, se asoma y entra.

## Bloque H. Radio funcional y el momento de poner el disco
1. Al acercar el disco a la radio, la cámara hace zoom suave hacia la radio. Cuando suelta el disco, entra por la ranura, hay una espera corta (como un equipo real leyendo el disco, ~1,5 a 2 s, con el display mostrando "READING") y recién ahí arranca el tema. Después la cámara vuelve sola a la vista de manejo.
2. Display de la radio: "TRACK 01", tiempo corriendo, nombre del tema.
3. Controles en la radio, clickeables y con el mismo cursor de texto: track anterior / siguiente, volumen de la música + y -, y volumen de la lluvia (ambiente) + y -. Expulsar el disco.
4. Ubicación exacta de la radio: ver bloque D. Hoy está mal puesta.

## Bloque I. Carga y continuidad
1. Sacar la pantalla "entrar al auto". La reemplaza un loader con el logo de mthd_405: public/brand/mthd_logo.svg (el sol con ojos, color #121112; sobre fondo oscuro invertirlo a claro). Animación simple y sobria (por ejemplo, rotación lenta o un pulso), sin texto de relleno.
2. Mientras se ve el logo se carga TODO: modelos, texturas, sonidos, y se precalientan todos los estados del bloque F. Puede tardar lo que haga falta. Cuando termina, fundido del logo directo a la escena.
3. Regla general: es una sola escena, sin cortes. Abrir el apoyabrazos, mirar la caja, ir a la radio y volver son movimientos de cámara continuos con easing, nunca cambios de escena. Ningún frame de más de 33 ms.

## Pendiente (no tocar ahora)
- Entorno y fondo definitivos.
- Discos reales.

## Al final
Arriba del todo en docs/LOG.md: qué se resolvió de cada bloque, captura antes y después, la comparación web raw contra R0-cycles-cabina.png, y qué quedó sin resolver.
