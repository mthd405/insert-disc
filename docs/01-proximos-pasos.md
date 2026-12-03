# Próximos pasos

Leer completo antes de arrancar. Ir en orden. Commit después de cada paso.

## Reglas para todo
- La ciudad NO se toca. Queda como está: va fuera de foco y no suma. Todo el trabajo va al interior del auto, materiales, luz y CDs.
- Después de cada cambio: screenshot con Playwright de las poses cabina, guantera, consola e inspect, al lado de las capturas anteriores en docs/capturas. Si no mejoró, no avanzar.
- Cada vez que algo esté listo para mirar, frenar y mostrarme la captura antes de seguir.

## 0. Punto de retorno
- git init + commit de todo como está ahora.
- Sumar car-interior.zip y node_modules al .gitignore.

## 1. Bugs que se ven en docs/capturas
1. Inspect (02 y 03): la caja sale borrosa y la ciudad nítida (se leen ventanas y trazos de RainFall). El target del DOF tiene que seguir la posición real del JewelCase en mano. Ciudad y RainFall siempre fuera de foco.
2. El tablero se moja: la capota pasa los 1.15 m de la máscara por profundidad. Reemplazarla por una máscara del mesh del parabrisas en un render target aparte.
3. En inspect la caja se lee como cartón porque el environment es la ciudad oscura. En esa pose, cambiar scene.environment por un Environment de drei con 2 o 3 Lightformers alargados (cálido del plafón, franja fría del parabrisas). Volver a la sonda al salir. Tiene que aparecer la línea de luz en los biseles de 0,35 mm.
4. RainGlassEffect: sacar el oscurecimiento del menisco (col *= 1 - rim*0.42). Sobre fondo oscuro se lee como mugre. Dejar solo el filo claro.

## 2. Interior del auto (reemplaza el blockout)
Modelo: public/models/source/Jaguar_XJ220_FBX.fbx. Créditos en CREDITS.md (CC BY 4.0, Gerhald); mostrarlos en el HUD o en una pantalla de créditos.
Datos: FBX en centímetros, dos mallas: XJ220_3 (todo el interior en una pieza) y weel (volante). Sin materiales.

En Blender, por script como la caja (no modelar el interior desde cero):
1. Importar, pasar a metros y encuadrar con la cámara de 35 mm: volante abajo a la izquierda, pilar A y marco del parabrisas dentro del cuadro.
2. Separar XJ220_3 por partes sueltas y agrupar por zona: tablero, capota del instrumental, rejillas, consola central, puertas, asientos, techo, pilar A, marcos de vidrio.
3. PARAR acá: render clay del encuadre y mostrármelo antes de materializar.

## 3. Materiales
- Plástico gris oscuro granulado: tablero, consola, puertas.
- Tela jaspeada gris: asientos y techo.
- Goma negra mate: volante, burletes.
- Vidrio en parabrisas y laterales. No escribe profundidad; tiene que seguir funcionando con la máscara de lluvia.
- Reusar los mapas de relieve que ya existen (vinilo, tela, alfombra) sobre la geometría nueva.

## 4. Luz horneada
- Segundo UV sin solapes (lightmap) para todo el interior.
- Bake de lightmap + AO en Cycles con OptiX (3080) con las luces fijas: farol de sodio y cartel rojo.
- Cargarlo como lightMap / aoMap. Sacar hemisphereLight y ambientLight.
- Dinámicas solo: faros que pasan, display del equipo y plafón.
- Exportar GLB con Meshopt.

## 5. Nueva caja de CDs en la consola central
Referencia: el compartimento entre los dos asientos de una Toyota Hilux 2013, con la tapa que sirve de apoyabrazos.
- Ubicación: en la consola central, detrás de la palanca de cambios y los dos botones, corrida un poco hacia el conductor.
- Es geométrica: se puede modelar por script como la caja de CD. Si el modelo ya tiene un hueco ahí, usarlo.
- La tapa se abre con una tecla (como G y V) y con clic.
- Adentro: TODOS los CDs de la colección, parados en fila, alineados, mostrando solo la franja superior (el borde de la caja con el lomo). Lectura de arriba hacia abajo.
- Hover sobre un disco: sube un poquito, unos 15 a 20 mm, con easing suave, y se lee el título en el HUD.
- Clic: lo saca y pasa a inspect con el flujo que ya existe.
- Al abrir la tapa, prender una luz chica adentro, como la de la guantera.

## 6. Guantera con gravedad
- Hoy los discos están ordenados y flotan con una gravedad ilógica. Tienen que quedar tirados como en un auto real: algunos apoyados en diagonal contra la pared, uno o dos acostados, uno encima de otro, alguno abierto.
- Que caigan con física de verdad: simular la caída una sola vez (rigid body en Blender o @react-three/rapier al cargar), dejar que se asienten y congelar las poses. En runtime no corre física.
- La guantera queda con unos pocos discos sueltos (3 o 4) más papeles o un mapa; la colección ordenada vive en la consola.

## 7. Verificar al final
- Visera (V) con el esquema de luz nuevo.
- Botones del equipo con el esquema de luz nuevo.

## Pendiente de mi parte
- Lista de discos y tapas en JPG. Hasta entonces seguir con las tapas generadas.
