# Correcciones, ronda 4

Leé esto entero antes de tocar nada. Mismo método que la ronda anterior: en cada punto, captura, comparar contra las referencias y R0-cycles-cabina.png, anotar en docs/LOG.md qué sigue mal, iterar hasta que esté bien. Commit por punto. No termines el turno al cerrar un bloque.

Estado: funciona mejor. El ambiente, el scroll de la consola, elegir un CD y agarrarlo están bien: no tocarlos. Todavía le falta bastante.

## Bloque A. Pantalla de carga
1. El logo se llena como un vector sólido, de un solo color. Sin sombra, sin gradiente, sin brillo, sin nada encima.
2. El llenado tiene que ser suave, con easing de entrada y salida, como un loader bien hecho. Nunca a saltos.
3. Por qué hoy se traba: la compilación de shaders bloquea el hilo principal, y cualquier animación hecha en JS se congela con él. Soluciones:
   - El llenado se hace con algo que corre en el compositor del navegador y no depende de JS: un rectángulo sólido dentro de la máscara del logo que sube con transform: scaleY y una transición CSS. Eso sigue moviéndose aunque JS esté bloqueado.
   - El progreso que se muestra persigue al real con interpolación (nunca salta de 40 a 80).
   - La compilación se reparte en tandas chicas entre frames (y usar compileAsync con KHR_parallel_shader_compile si el navegador lo soporta) en vez de un bloque de 15 segundos.
4. Criterio: grabar la carga en video y que no haya un solo frame congelado en el logo.

## Bloque B. Luz general y lectura del auto
1. La escena está muy oscura. Mantener el ambiente, pero subir lo suficiente para que se entienda dónde está la radio, dónde está la consola y la forma del auto. Subir de a medio paso de exposición y comparar.
2. Hay luces azules por debajo de los vidrios y zonas sueltas muy iluminadas: el borde de abajo de la butaca se prende mientras la butaca y el piso quedan negros. Es un contraste sin sentido que no deja entender el auto. Encontrar de dónde sale (luz en vivo que se filtra, costura del horneado, rebote mal calculado) y corregirlo. Cada superficie se ilumina según de dónde viene la luz de verdad.
3. Mejorar la iluminación global: que los rebotes se sientan coherentes en todo el interior, comparado contra R0-cycles-cabina.png.
4. Limpiaparabrisas: sacarlos. No se ven y no suman.

## Bloque C. Gotas (siguen muy grandes)
Sigue sin funcionar. Cambiar de enfoque:
1. Hacer las gotas en Blender: un tile de vidrio de unos 20 x 20 cm con miles de gotas como semiesferas achatadas, dispersas con Geometry Nodes con la distribución real (la mayoría de 0,3 a 1 mm de radio, pocas hasta 2 mm, alguna grande juntada). Hornear el normal map y una máscara de espesor a 2048 px. Ese tile se repite sobre el vidrio en coordenadas reales (metros), no en coordenadas de pantalla.
2. Las gotas animadas (impactos en el parabrisas, hilos en los laterales) se suman encima de ese tile estático.
3. Criterio medible: en una captura a 1920 x 1080, la mayoría de las gotas miden entre 2 y 6 px de diámetro, alguna hasta 12 px. Igual que en 01-referencia-nitidez.png. Medilo en la captura, no a ojo.
4. Cada gota nítida, con su punto de brillo y la refracción del fondo desenfocado.

## Bloque D. Radio (la modelo yo)
Voy a modelar la radio yo en Blender. Prepará todo para que pueda hacerlo:
1. Generá blender/radio_base.blend: el interior completo como está ahora, con la radio actual oculta y una caja de referencia exactamente en el volumen medido con medir_radio.py (nombre: REF_radio_volumen), en metros, con los mismos ejes que el resto del proyecto. Avisame la ruta en el resumen del LOG.
2. Yo te devuelvo blender/assets/radio.blend y su export public/models/radio.glb con estas piezas separadas, cada una con su origen en su pivote:
   - radio_body: la carcasa y el frente de plástico, con el hueco de la ranura modelado.
   - radio_display: el plano de la pantalla, con UV de 0 a 1 llenando el display (ahí dibujás el texto).
   - radio_slot: un plano negro dentro de la ranura (es el destino donde se suelta el disco).
   - radio_knob_vol: la perilla de volumen, con origen en su eje de giro.
   - radio_btn_prev, radio_btn_next, radio_btn_play, radio_btn_eject: un objeto por botón, con origen en el centro de su cara trasera (para animar el pulsado hacia adentro).
   Los materiales van solo nombrados (body, display, button, knob); los reemplazás vos.
3. Mientras no esté mi archivo: no gastes más tiempo modelando la radio. Seguí con el resto y dejá preparado el código para cargar radio.glb por nombre de pieza, así cuando llegue solo hay que soltarlo.

## Bloque E. Consola y CDs
1. Con la tapa cerrada, el primer clic SIEMPRE abre la tapa del apoyabrazos con su animación y la cámara hace zoom a los CDs. Mientras la tapa está cerrada, los CDs no son clickeables: hoy a veces agarrás un disco sin haber abierto la tapa.
2. Bug: a veces el CD queda pegado al mouse, girando como si tuvieras el clic apretado cuando no lo tenés. Es el estado de "arrastrando" que no se cancela. El arrastre tiene que terminar en todos los casos: pointerup, pointercancel, lostpointercapture, el mouse saliendo de la ventana y la ventana perdiendo el foco. Usar setPointerCapture al empezar a arrastrar. Probarlo a propósito: soltar el clic fuera de la ventana, cambiar de pestaña a mitad del arrastre.
3. Hover estilo basement en lo interactivo (apoyabrazos, radio, botones de la radio). Cómo lo hacen (src/components/routing-element/frag.glsl; reimplementar, no copiar): un plano que cubre el perímetro del objeto, con un borde fino blanco de 1,3 px al 20 % de opacidad y relleno de líneas diagonales finas al 15 % de opacidad, en coordenadas de pantalla (separación de 0,006 del ancho de pantalla), que aparece con un fundido corto. Acá, en vez de un rectángulo, seguir el contorno del objeto (el perímetro del apoyabrazos), y en los colores de la escena.

## Bloque F. El CD en la mano
1. Sigue brillando demasiado en un ángulo específico. Ponerle tope al reflejo: el punto más brillante del CD no puede superar a la luz más brillante de la calle en pantalla. Revisar los Lightformers de inspect y la rugosidad mínima del acrílico. Probar girándolo despacio 360° en los dos ejes y mirar cada cuadro.
2. Con el CD en la mano, al llevar el mouse hacia la radio, la cámara va cerca de la radio: el frente ocupa más o menos un tercio del cuadro y el display se lee. Ahí ves la ranura para meter el disco, el track, play, pausa y volumen.

## Bloque G. Controles de sonido
1. La lluvia suena muy fuerte: bajarla bastante por defecto.
2. Abajo de la pantalla, una barra mínima con un slider de sonido ambiente (lluvia), con el mismo estilo del cursor de texto. Solo eso ahí.
3. El volumen de la música se maneja desde la radio (perilla y botones), no desde la barra.

## Al final
Arriba del todo en docs/LOG.md: qué se resolvió de cada bloque, capturas antes y después, la ruta de radio_base.blend, y qué quedó sin resolver.
