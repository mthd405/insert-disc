# Correcciones, ronda 2

Leé esto entero antes de tocar nada. Son mis correcciones después de probar la escena, ordenadas por prioridad, más observaciones sobre las capturas A0, 91, 92 y 93.

Mismo método que la sesión anterior: en cada punto, captura, compararla contra las dos referencias de abajo, anotar en docs/LOG.md qué sigue mal, y volver a iterar ese punto hasta que esté bien. Commit por punto. Si algo se rompe, volver al último commit bueno. No hay nadie para contestar preguntas. No termines el turno al cerrar un bloque; seguí con el siguiente, y al terminar todos, seguí dando rondas de pulido mientras la captura siga lejos de la referencia.

## Referencias
- docs/capturas/00-referencia-mood.png: mood, película, grano, lluvia en el vidrio.
- docs/capturas/01-referencia-nitidez.png: NUEVA. Manda en NITIDEZ, LUZ y AMBIENTE. NO se toman sus colores: la paleta actual se queda como está (nada de neón rosa, cian o blanco).
  Lo que hay que sacarle a esa foto:
  - Todo lo de adentro es nítido y legible: se entienden los botones del equipo, la curvatura del tablero, los cantos del volante, los CDs. Nada blando, nada con halo.
  - Contraste fuerte: oscuridad profunda, y la luz pega justa solo donde tiene que pegar.
  - Cada superficie del interior refleja la luz de afuera: reflejos especulares definidos sobre plástico, cantos y CDs. Así se lee la forma sin iluminar el auto.
  - Los CDs: nítidos, con el reflejo de la luz cortando limpio sobre la caja y el disco. Esa es la vara para el CD en la mano y para la consola.
  - Gotas chicas, nítidas, abundantes, cada una con su punto de luz. El vidrio en foco.
  - Afuera, todo totalmente desenfocado: bokeh grande y suave.
  Contraste entre las dos: adentro y el vidrio súper nítidos; afuera, deshecho.
- Se puede agregar un cartel de neón afuera para que el interior tenga una fuente fuerte que refleje, pero en los colores que ya tiene la escena (ámbar sodio y rojo). Solo geometría emisiva, sin pointLight que lave el interior.
- La luminosidad general y los colores actuales están bien. Lo que cambia es nitidez, contraste y reflejos.

NO tocar: la geometría de la ciudad y el fondo (los trabajo yo después; sí se puede sumar el cartel de neón), los colores actuales, la luminosidad general del auto, el movimiento de cámara con el mouse, el hover que levanta el CD.

## Bloque A. Limpiar el render (lo más importante)
Hoy se ve a toon shading raro: todo tiene doble línea en los bordes, halos y glows que no se sabe qué son. El post se fue de mano.
1. Diagnóstico primero: capturar la cabina con ?raw=1 y después agregando cada pase de a uno (sharpen, bloom, halation, aberración, grano, grade). Guardar una captura por pase y anotar cuál mete la doble línea y cuál los glows.
2. La doble línea en el volante y los cantos es casi seguro la máscara de enfoque (unsharp mask): mete halos claros y oscuros en cada borde. Sacarla o bajarla al mínimo.
3. Glows sin sentido: el manchón verde abajo a la derecha (resplandor del display), la banda naranja de la capota del tablero que se lee como una barra de luz, el halo rojo del apoyabrazos. Cada fuente chica tiene que iluminar solo lo que tiene al lado.
4. Criterio: geometría base limpia y nítida, y por arriba solo un grade suave más una pasada de grano fino. Menos pases, no más. Moody por la luz, no por los filtros.

## Bloque B. Vidrios y techo
REGLA: el auto está perfecto como está. No inventar ni cambiar nada de su geometría ni de sus coberturas. Lo único que se toca del auto son vidrios, techo y retrovisor.
1. No se sabe dónde termina ni dónde empieza cada vidrio. Ajustar los vidrios a las aberturas reales del modelo para que calcen justo con sus marcos. El borde se tiene que leer por luz y material (un leve reflejo en el canto, la serigrafía negra del perímetro como textura sobre el mismo vidrio), no por geometría nueva.
2. El auto parece descapotable: hay gotas o vidrio donde va el techo. Cerrar el techo (chapa con tapizado, si el modelo no lo trae completo). La máscara de lluvia no puede tocar el techo.
3. La estela blanca diagonal en el vidrio lateral izquierdo (A0) no es nada real: sacarla.
4. Retrovisor: el modelo ya trae uno (se ve en el clay, arriba a la derecha). Verificar que esté visible en la escena y con material de espejo que refleje la calle. Solo si no está, agregar uno simple.

## Bloque C. Lluvia
1. Los trazos que caen afuera (RainFall) se ven como cachos gigantes. Mucho más finos, más cortos y más transparentes, casi invisibles salvo contra las luces.
2. Parabrisas: las gotas que corren van hacia arriba, y es física rota. En un auto parado corren hacia abajo siguiendo la inclinación. Revisar el eje de la coordenada de vidrio.
3. Parabrisas: impactos. Cada tanto una gota nueva cae y estalla, un salpicón chico que se asienta. Es lo que hace que se sienta que está lloviendo ahora.
4. Vidrios laterales: como están verticales, el agua escurre mucho más: hilos que bajan en diagonal, empujados por el viento, gotas que se juntan y caen rápido.

## Bloque D. Materiales del interior
1. AO exagerado y mal mapeado: con 4.660 islas en 512 px queda manchado. Subir el lightmap a 2048 por zona con denoise, o bajar mucho el peso del AO horneado.
2. Normal maps demasiado rugosos: hoy se ve plasticoso. Que se sienta premium: cuero liso con poro fino en butacas, volante y apoyabrazos; plástico soft-touch casi liso en el tablero. Bajar la intensidad del relieve a la mitad o menos y probar.
3. Que se lean bien los apoyabrazos y la consola: cantos definidos, sin el halo rojo.
4. No agregar geometría al auto. Es pasada de material y luz: la forma del auto se tiene que empezar a entender por cómo la luz de afuera pega en los cantos y por la textura, no por modelar más.

## Bloque E. Cámara y transiciones
1. Cámara de manejo: acercarla un poco hacia adelante, unos 5 a 8 cm. Muy poco.
2. Pose de consola: se siente que la cámara está muy atrás o la consola muy adelante. Acercarla.
3. Transiciones: hoy se frisa y salta. Todo tiene que ser un solo movimiento continuo, como girar la cabeza dentro del mismo auto. Probables causas: compilar shaders o regenerar el environment (PMREM) en el momento de cambiar de pose. Precompilar todo al cargar (renderer.compile), tener los environments armados de antemano y animar posición, rotación y foco juntos con easing.

## Bloque F. Consola y CDs
1. Desorden orgánico: hoy entran perfectos. Cada caja con un leve desfase aleatorio fijo: unos 1 a 3 mm de altura, 1 a 2 mm de lado, y entre 0,5° y 2° de inclinación. Ordenados, pero como en una caja real.
2. Luz de la consola: hoy al abrir la caja se ilumina de golpe y no tiene sentido. Poner un interruptor chico arriba (en el techo o en la consola) que se prende y apaga con clic. Con la luz apagada la consola se ve solo con la luz de la calle.

## Bloque G. El CD en la mano
Vara: los CDs de 01-referencia-nitidez.png. Nítidos, legibles, con el reflejo cortando limpio.
1. Está demasiado cerca de la cara: alejarlo a unos 38 a 42 cm.
2. Encandila: en cierto ángulo el reflejo explota y la caja queda blanca entera (ver docs/capturas/B0-bug-cd-encandila.png). Bajar los Lightformers de inspect y limitar el especular. Nunca puede ser lo más brillante del cuadro.
3. Sacar la refracción del acrílico: de costado, las letras y el logo se ponen borrosos. Es plástico de 1 mm, casi no refracta. Sin transmission: transparencia simple.
4. Menos brillante y más real: polvo fino, alguna huella, micro rayones en un roughness map. Que se vea usado.
5. La bandeja interna tiene que ser del mismo acrílico que la caja, con espesor y capas. Más espesor deja pasar menos transparencia y se lee más sólida. Todo más suave, sin el look de 2 o 3 materiales pegados.
6. Todo con el mouse, sin botones (sacar "Dar vuelta / Abrir / Poner en el equipo / Guardarlo"):
   - Arrastrar: girar la caja libremente con el mouse.
   - Doble clic sobre la caja: se abre.
   - Abierta, doble clic sobre el disco: lo agarrás. Lo llevás arrastrando hasta el equipo y lo soltás ahí para que suene.
   - Clic fuera de la caja o rueda hacia atrás: se guarda y vuelve a su hueco en la consola.

## Pendiente (no tocar ahora)
- Fondo y ciudad.
- Discos reales: los paso yo. Seguir con los ficticios.

## Al final
Arriba del todo en docs/LOG.md, un resumen: qué se resolvió de cada bloque, captura antes y después de cada uno, y qué quedó sin resolver.
