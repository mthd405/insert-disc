# Sesión larga 2: interacción, visual, entorno

No voy a estar por varias horas. Trabajás solo todo ese tiempo. Orden de prioridad, sin saltear:
1. Interacción (lo más importante: hoy está rota).
2. Visual.
3. Entorno.

## Método
- Mismo de siempre: cambio, captura, comparar contra las referencias (docs/capturas/00, 01, 02 y R0-cycles-cabina.png), anotar en docs/LOG.md qué sigue mal, iterar. Commit por arreglo. Si algo se rompe, volver al último commit bueno.
- No hay nadie para contestar. No termines el turno al cerrar una fase: pasá a la siguiente. Al terminar las tres, volvé a correr la prueba completa de la fase 1 y seguí arreglando lo que aparezca.
- Rendimiento: ya tenés el medidor de GPU (EXT_disjoint_timer_query_webgl2). Nada de lo que agregues puede subir el tiempo de GPU más de 2 ms sobre lo medido en la ronda 15. Medirlo después de cada cosa que sumes.

## Fase 1. Interacción

### 1.0 Prueba automática del flujo completo (hacerla primero)
Hoy se rompe y no hay forma de saberlo sin probarlo a mano. Armá un modo de prueba (?prueba=flujo) que, en un navegador real, haga solo el recorrido completo y deje un reporte:
- Para cada uno de los 19 discos: abrir el apoyabrazos, sacar el disco, abrir la caja, agarrar el disco, ponerlo en la radio, esperar que suene, pasar al tema siguiente y al anterior, subir y bajar el volumen, expulsar, guardar.
- Cambiar de disco con uno sonando, sin expulsar a mano.
- Casos de error: soltar el clic fuera de la ventana, cambiar de pestaña a mitad de un arrastre, hacer clic rápido varias veces seguidas, hacer doble clic durante una transición.
- En cada paso registrar: si llegó al estado esperado, el cuadro más lento de la transición, y errores de consola.
Si Playwright no está, instalalo en el proyecto (npm). El reporte va a docs/LOG.md. La fase 1 está terminada cuando la prueba pasa los 19 discos sin un solo fallo y sin cuadros de más de 33 ms.

### 1.1 Poner y sacar el disco (hoy "se traga todo")
Comportamiento correcto, como un estéreo de verdad:
1. Solo el disco entra en la ranura. La caja nunca entra. Al soltar el disco en la ranura, se desliza adentro y desaparece detrás del frente de la radio (recortado por la ranura, no se esfuma ni se encoge).
2. La caja vacía vuelve sola a su lugar en la consola, abierta o cerrada, y se nota que está vacía.
3. READING, espera corta, suena. El display muestra tema y tiempo reales.
4. Expulsar: el disco sale a medias por la ranura. Clic en el disco: lo agarrás y vuelve a su caja, y la caja vuelve a la consola.
5. Con un disco sonando, si ponés otro: el que estaba sale solo, vuelve a su caja, y entra el nuevo.
6. "No anda el disco": verificar que los 19 suenen. Si un tema falla en YouTube, saltar al siguiente y mostrar el aviso en el display.

### 1.2 Cámara
1. Un solo sistema de cámara con estados (manejo, consola, caja en la mano, radio). Movimiento con amortiguación crítica (resorte sin rebote), interrumpible: si cambiás de idea a mitad de camino, sale desde donde está, nunca salta.
2. Posición, rotación y foco se mueven juntos. El FOV no cambia entre estados.
3. Transiciones de 0,8 a 1,2 s. La mirada con el mouse sigue activa en cada estado, con límites suaves (sin topes secos).
4. Nunca un corte ni un salto. Si la prueba registra un cuadro de más de 33 ms en una transición, encontrar qué lo causa y precalentarlo en la carga.

### 1.3 Cajas, apoyabrazos y zooms
1. Primer clic en el apoyabrazos cerrado: se abre con su animación y zoom a los CDs. Cerrado, los CDs no se pueden tocar.
2. Hover en la fila, sacar un CD: se mantienen como están (andan bien).
3. Caja en la mano: arrastrar gira. Doble clic abre. Abierta: doble clic en la tapa cierra, doble clic en el disco lo agarra. El disco siempre por delante de la caja.
4. Con el disco en la mano, llevar el mouse a la radio: zoom a la radio, se ve la ranura y el display.
5. Guardar (clic fuera o rueda atrás): vuelve a su hueco.
6. El cursor de texto dice siempre qué podés hacer en cada estado.

## Fase 2. Visual
Pasada de calidad sobre lo que ya está. Captura, comparación contra las referencias, arreglar la diferencia más grande, repetir. Pendientes conocidos del LOG:
- La costura horizontal de un píxel cerca del borde de arriba del parabrisas.
- El bloque C1 de docs/05-correcciones.md (gotas) si sigue sin hacerse.
- Los reflejos del CD en la mano: ningún ángulo puede encandilar.
- La radio y la consola tienen que leerse claras.

## Fase 3. Entorno
Todo lo de afuera está desenfocado, así que el detalle que se lee es la luz. Ahí va el trabajo:
1. Autos que pasan, mucho más detallados en lo que se ve:
   - Pares de faros con la separación real de un auto, y luces traseras rojas, con luz de freno cuando frenan y algún giro (guiño).
   - Reflejo de los faros sobre el asfalto mojado, alargado hacia la cámara.
   - Spray de agua de las ruedas iluminado por los faros.
   - Variedad: autos, alguna camioneta, un colectivo con su interior iluminado, un taxi. Velocidades distintas, alguno que frena en el semáforo.
   - Silueta oscura del vehículo contra las luces de atrás, no un bloque.
2. Personas: si quedan bien desenfocadas (siluetas con paraguas que cruzan, recortadas contra las vidrieras), quedan. Si se ven como muñecos o rompen la ilusión, sacalas. Decidilo comparando capturas con y sin, y anotá por qué.
3. Todo dentro del presupuesto de GPU.

## Al final
Arriba del todo en docs/LOG.md: el reporte de la prueba automática (19 de 19 o cuáles fallan), qué se resolvió de cada fase con captura antes y después, el tiempo de GPU final, y qué quedó sin resolver.
