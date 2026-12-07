# Correcciones, ronda 6

Leé esto entero antes de tocar nada. Mismo método: captura, comparar contra las referencias, anotar en docs/LOG.md, iterar, commit por arreglo. Después de cada cambio de interacción, correr ?prueba=flujo. No termines el turno al cerrar un bloque.

Capturas de esta ronda, en docs/capturas/: C1-manchas-abajo.png, C2-lado-acompanante-low-res.png, C3-destellos-estaticos.png, C4-luz-detras-del-retrovisor.png, 04-referencia-ui.png.

Orden: A (artefactos), B (luz), C (lluvia), D (interacción y pistas), E (UI), F (revisión y abrirlo en Chrome).

## A. Artefactos visuales
1. C1: dos manchas claras y blandas abajo, a izquierda y derecha. Identificar qué son (probable: bordes de las butacas o rodillas del tablero con un brillo especular fuera de foco). Si es una superficie real, corregir su shading para que se lea como lo que es; si no aporta, apagarle el brillo. No pueden verse como manchas sin forma.
2. C2: el lado del acompañante se ve de baja resolución. El ruido parejo sobre el vidrio derecho y sobre la vidriera se lee como ruido de sensor, no como gotas ni grano. Revisar la escala del grano de película (más fino, a escala de píxel, no de varios píxeles) y la de las gotas en ese vidrio. Comparar contra 01-referencia-nitidez.png.
3. C3 y C2: los destellos en estrella estáticos (centro del velocímetro, botones de la radio) no van. Un destello de estrella solo tiene sentido en una fuente muy brillante y se mueve con ella; acá son puntos chicos y quietos. Sacarlos. Revisar también la línea diagonal violácea que cruza la puerta en C3.

## B. Luz
1. C4: detrás del retrovisor hay una forma de luz naranja (barras horizontales sobre una silueta oscura) que no se entiende si es un atardecer, un colectivo o una vidriera. Si es un vehículo, que se lea como vehículo; si no, corregirla o sacarla.
2. El retrovisor no se lee: le falta rim light. Que el canto del espejo agarre la luz de afuera y el espejo refleje algo de la calle.
3. Reevaluar la luz de toda la escena para calcular mejor los rebotes. El mood está bien y se mantiene; faltan detalles de luz: cantos que agarran luz, rebotes del rojo y el ámbar de la calle sobre las superficies cercanas, el techo apenas tocado por la luz que entra. Comparar contra R0-cycles-cabina.png.

## C. Lluvia
1. Las gotas caen muy rápido. Más lentas, como en un vidrio real con el auto parado: las gotas se juntan, se quedan, y cada tanto una se suelta y baja.
2. Que cubran la totalidad de cada vidrio, de borde a borde, sin zonas lisas.

## D. Interacción y pistas
1. Al entrar en la escena tiene que haber un indicio de que hay que abrir el apoyabrazos central para ver los CDs. Sutil y lindo, por ejemplo: después de unos segundos sin interacción, el contorno rayado de la tapa late suave una vez y aparece el cursor de texto cerca ("Open the armrest"). Se repite cada tanto hasta que lo abrís por primera vez, y después nunca más.
2. Lo mismo con la tecla de la luz: está perfecta, pero no se ve y nadie la va a tocar. Cuando abrís la consola y está oscura, el LED de la tecla respira suave y su contorno late una vez. Desaparece después de usarla la primera vez.
3. Cuando un disco empieza a sonar, la cámara se QUEDA mirando la radio. No vuelve sola a la vista de manejo. Si el usuario quiere, sale con la rueda o con clic afuera.

## E. UI
Los botones de ahora se ven genéricos, como hechos por una IA. Referencia: docs/capturas/04-referencia-ui.png. Lo que hay que tomar de ahí:
- Tipografía monoespaciada en mayúsculas.
- Bloques rectangulares con esquinas apenas redondeadas, fondos de color en tono bajo (el color del valor oscurecido) y el valor en el color pleno.
- Slider partido en dos tramos con un tirador fino blanco en el medio, con etiqueta y porcentaje dentro de cada tramo.
- Nada de sombras, gradientes ni bordes gruesos.

Cambios:
1. Unificar en una sola barra los créditos y el volumen de la lluvia, con ese estilo (el slider de la lluvia como el de la referencia: RAIN XX% de un lado).
2. Al costado, una leyenda de controles fija y discreta, con íconos de mouse y trackpad (no de teclado): arrastrar para girar, doble clic para abrir, clic para tomar, rueda para volver. Que se pueda ocultar.
3. La tarjeta "Now playing" y el cursor de texto con el mismo sistema visual.

## F. Revisión final y abrirlo
1. Recorrer todo el flujo a mano en el navegador y correr ?prueba=flujo con los 19 discos.
2. Al terminar, levantar el servidor de desarrollo y abrir la escena en Chrome en localhost para que la vea (en Windows: start chrome http://localhost:PUERTO). Dejar el servidor corriendo.
3. Arriba del todo en docs/LOG.md: qué se resolvió de cada bloque con capturas antes y después, el resultado de la prueba, la URL local y qué quedó pendiente.
