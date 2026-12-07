# Correcciones, ronda 7

Leé esto entero antes de tocar nada. Mismo método: captura, comparar contra las referencias, anotar en docs/LOG.md, iterar, commit por arreglo. Después de cada cambio de interacción, correr ?prueba=flujo. No termines el turno al cerrar un bloque.

Captura de esta ronda: docs/capturas/D0-vidrios-como-deben-cortar.png (marcado por Santi: 1 en rojo = parabrisas, 2 en azul = ventanilla del conductor).

## A. Cámara más adelante
La posición de manejo se siente lejos: sobra espacio y uno siempre está más cerca del volante.
1. Correr la cámara de manejo hacia adelante, hacia el volante. Probar 6, 10 y 14 cm, sacar captura de cada una y quedarse con la que se sienta como estar sentado manejando sin que el volante tape el tablero. Anotar en el LOG cuál y por qué.
2. Las demás poses (consola, caja en la mano, radio) se recalculan desde la nueva posición; las transiciones siguen suaves.

## B. Dónde cortan los vidrios
Hoy los vidrios cortan en un lugar que no es. Tienen que cortar por donde pasa la estructura que arma el techo: el parante A.
1. Parabrisas (1, rojo): desde el parante A del conductor hacia la derecha, hasta el parante A del acompañante, y desde el tablero hasta el borde del techo.
2. Ventanilla del conductor (2, azul): todo lo que queda a la izquierda del parante A, hasta el marco de la puerta, y desde la línea de la puerta hasta el techo.
3. Que el borde de cada vidrio coincida con la cara del parante en pantalla: ni un hueco sin vidrio ni vidrio por encima del parante. Revisar también el rectángulo más claro que se ve dentro de la ventanilla del conductor: no puede haber cortes ni cambios de tono en el medio del vidrio.
4. Lo mismo del lado del acompañante.

## C. Forma y shading de las gotas
El movimiento de las gotas está bien, no tocarlo. Lo que está mal es cómo se ven: en la ventanilla del conductor parecen rayitas blancas opacas.
1. Una gota es casi transparente: lo que se ve adentro es el fondo refractado e invertido, no un relleno blanco.
2. Borde: un filo fino más oscuro en el contorno (donde la gota desvía la luz) y un punto de brillo nítido arriba, del lado de la luz más fuerte.
3. Abajo de la gota, apenas más claro (la luz que la gota concentra).
4. Formas irregulares: gotas grandes achatadas y deformadas por el peso, las chicas casi redondas. Nada de rayitas uniformes.
5. Comparar contra 01-referencia-nitidez.png ampliando un recorte de las dos al mismo tamaño.

## D. Luz de la consola
Hoy, al cerrar el apoyabrazos se apaga la luz. Tiene que ser independiente: la luz la prende y la apaga solo la tecla. Si quedó prendida y cerrás el apoyabrazos, sigue prendida (y se ve el filo de luz que escapa por la tapa); al volver a abrir, sigue como estaba.

## E. UI
1. La leyenda de controles va abajo, dentro de la barra del menú principal (créditos y lluvia), no aparte.
2. El control de sonido va arriba, al lado de la tarjeta de la canción que está sonando.
3. En la esquina donde hoy está el símbolo de sonido va el logo de mthd_405 (public/brand/mthd_logo.svg, en claro sobre el fondo), chico, con el mismo sistema visual de la UI.

## F. Sacar la hoja
Sacar la hoja que está pegada sobre el parabrisas.

## G. Sonido de lluvia real
El de ahora suena a ruido blanco. Reemplazarlo por grabaciones reales:
1. Fuente: grabaciones con licencia libre, preferentemente CC0 de Freesound (freesound.org) o de Pixabay (pixabay.com/sound-effects). Buscar grabaciones hechas DESDE ADENTRO de un auto: lluvia sobre el techo y el parabrisas. Anotar en CREDITS.md autor, link y licencia de cada una (aunque sea CC0).
2. Armar el ambiente en capas, cada una con su volumen:
   - lluvia sobre el techo del auto (el golpeteo grave y cercano, la base);
   - gotas sobre el parabrisas y la ventanilla (más agudas, sueltas);
   - la calle mojada de fondo: lluvia lejana y el siseo de neumáticos sobre agua;
   - cada auto que pasa en la escena, con su sonido de neumáticos mojados sincronizado con su paso (de izquierda a derecha según de dónde viene).
3. Loops sin corte audible: fundido cruzado en el punto de loop, y archivos de al menos 1 a 2 minutos para que no se note la repetición.
4. Con la música sonando, la lluvia baja un poco sola, y vuelve cuando se pausa.
5. El slider de lluvia controla todas las capas juntas.
6. Comprimir a .ogg o .mp3 de buena calidad para que no pese en la carga.

## H. Optimizar carga y fluidez
1. Medir primero: tiempo hasta ver el logo, tiempo de carga total, peso de cada recurso (modelos, texturas, audio, lightmaps) y cuadros lentos durante la navegación. Anotar los números en el LOG antes y después.
2. Texturas en KTX2 (gltf-transform), modelos con Meshopt o Draco, audio comprimido. Nada de texturas más grandes de lo que se ven en pantalla.
3. Cargar primero lo que se ve al entrar (cabina, vidrio, calle) y después, en segundo plano, lo que se usa más tarde (arte de los 19 discos, la caja abierta, la radio de cerca), sin congelar la escena.
4. Revisar fugas de memoria y texturas duplicadas (por ejemplo, el arte de cada disco cargado más de una vez).
5. Criterio: la carga tiene que bajar y ningún cuadro puede pasar los 33 ms, ni durante la carga en segundo plano.

## I. Shading y diseño de las cajas de CD
Referencias: docs/capturas/06-referencia-caja-acrilico.png y 07-referencia-caja-brillo.png.
1. Que brillen como en las referencias: el acrílico se lee por sus cantos y biseles, que agarran líneas de luz finas y nítidas, y por reflejos suaves y largos sobre las caras planas. Sin destellos que quemen la cámara: el punto más brillante de la caja nunca supera la luz más brillante de la calle en pantalla (es la regla de siempre).
2. Plástico mejor puesto: transparente de verdad (se ve el disco y el librito a través, con una leve refracción en los cantos gruesos, no en las caras), con espesor en los bordes, y la bandeja con sus nervios y relieves como en la referencia 06.
3. Rayones leves: microrayas finas en la tapa que solo aparecen cuando agarran la luz, algo de polvo y alguna huella. Sutil, nunca un patrón que se repita.
4. El disco con el tornasolado leve de la referencia 07 cuando le pega la luz, controlado, sin quemar.
5. Diseño: hay un lugar de la caja que no se llena por completo y queda raro. Revisar el modelo de la caja contra la referencia 06 (la bandeja llena toda la caja hasta los bordes, con la bisagra y las lengüetas moldeadas) y rellenar con plástico cualquier hueco o zona vacía que no tenga una caja real. Captura antes y después, en clay y con material.

## Al final
Arriba del todo en docs/LOG.md: qué se resolvió de cada bloque con captura antes y después, la distancia de cámara elegida, el resultado de la prueba, y qué quedó pendiente.
