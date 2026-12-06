# Radio, CD en la mano y selección

Leé esto entero antes de tocar nada. Mismo método: captura, comparar, anotar en docs/LOG.md, iterar, commit por arreglo. Usá la prueba automática (?prueba=flujo) después de cada cambio de interacción. No termines el turno al cerrar un bloque.

Orden: A (selección, es un bug concreto), B (CD en la mano y cámara), C (radio), D (pulido general).

## A. Selección (contorno con rayado): sigue al objeto, sin estela
Síntomas: al sacar el mouse queda una estela hasta que se va; pasando el mouse varias veces seguidas se buguea; con la cámara moviéndose, el contorno aparece en otro lugar que no es el del objeto.

Causa probable, ya vista en el código:
- HoverMask.tsx dibuja la máscara en un useFrame con prioridad -1, o sea ANTES de que DriverCamera (prioridad 0) mueva la cámara y antes de que InspectView y HeadUnit muevan sus objetos. La máscara sale con la cámara y las posiciones del cuadro anterior: durante cualquier movimiento queda corrida un cuadro, y eso se ve como estela o como contorno en otro lugar.
- Y el fundido (uFuerza en Effects.tsx) es independiente de qué objeto está marcado: al cambiar rápido de un objeto a otro, la fuerza viene de uno y la máscara es del otro.

Arreglo:
1. La máscara se dibuja en el mismo cuadro y con la misma cámara que la imagen final, después de que todo se movió: dentro del update del efecto de contorno (que corre durante el render del compositor) o con una prioridad que garantice que corre después de cámara y objetos. Antes de dibujarla, camera.updateMatrixWorld() y los objetos con su matriz al día.
2. El fundido de salida sigue al objeto: mientras se apaga, se sigue dibujando el objeto que se fue en su posición ACTUAL, nunca una máscara congelada.
3. Al pasar de un objeto a otro: el viejo se apaga y el nuevo se prende, cada uno con su fuerza propia. Nada de una sola fuerza compartida.
4. Prueba: mover la cámara con el mouse mientras hay algo señalado, pasar el mouse rápido varias veces por la tapa, la ranura y los botones, y comparar cuadro a cuadro que el contorno nunca se separa del objeto. Grabar un video corto y mirarlo.

## B. El CD en la mano y el camino a la radio
1. El CD nunca sale de la pantalla. Al girarlo o moverlo, su esfera envolvente se limita al cuadro visible con margen (un 10 % del borde). Si al girar se saldría, se corre hacia adentro. Probarlo girándolo en todas las direcciones y en distintos tamaños de ventana.
2. Revisar el plano de corte cercano (near) de la cámara: si el CD o la radio quedan más cerca que ese plano, se cortan y "desaparecen partes". Bajar el near lo justo (por ejemplo 2 a 5 cm) y verificar que no aparezca z-fighting en el tablero.
3. Flujo nuevo, más simple: cuando agarrás el disco de la caja abierta, la cámara va sola hasta la radio y el disco te acompaña en la mano. La caja vacía vuelve a la consola. Ahí ves la ranura y el display.
4. Meter el disco: lo acercás a la ranura y, desde unos centímetros, la ranura lo "atrapa": se alinea solo y entra deslizándose, tapado por el frente de la radio. Que no haga falta puntería de píxel. Si lo soltás lejos de la ranura, vuelve a tu mano, no se cae ni desaparece.
5. Revisar con la prueba automática los 19 discos y todos los casos de error (soltar fuera de la ventana, cambiar de pestaña, clics rápidos).

## C. La radio
Modelala vos en Blender por script, con lo que ya existe, y mejorala. Hoy hay partes que se pierden.
1. Medidas de un estéreo single DIN real, encastrado en el volumen ya medido (medir_radio.py).
2. Piezas separadas como estaba previsto: radio_body, radio_display, radio_slot, radio_knob_vol, radio_btn_prev / next / play / eject, cada una con origen en su pivote.
3. La ranura, modelada en serio, que es donde se mira:
   - Labio biselado alrededor de la abertura, que agarra un filo de luz.
   - Cavidad con profundidad real (unos 3 a 4 cm hacia adentro), negra adentro, para que el disco tenga dónde entrar.
   - Dos cortinas finas de fieltro o goma en la abertura, que se abren al pasar el disco.
   - La abertura de 125 mm de ancho y unos 2 mm de alto, centrada.
4. "Partes que se pierden": revisar normales invertidas, caras sin espesor, z-fighting con el tablero, backface culling y el near de la cámara (B2). Cada cara visible desde la pose de radio tiene que verse. Render de control desde esa pose en Blender y en la web, lado a lado.
5. Display legible, botones y perilla con su relieve, todo nítido desde la pose de radio. Hornear su lightmap y AO como el resto del interior.
6. El clay primero: render en Blender de la radio sola en gris, desde la pose de radio. Compararlo contra fotos de estéreos con CD de los 90 que encuentres y corregir la forma antes de materializar.

## D. Pulido general
Después de A, B y C:
1. Física y mecánica de agarrar, abrir y meter: pesos, easing, que cada movimiento se sienta como un objeto real (un poco de inercia al soltar, la tapa que frena al final, el disco que entra con un pequeño tirón del mecanismo).
2. Seguir detallando y optimizando la escena con el método de siempre, dentro del presupuesto de GPU.
3. Volver a correr la prueba automática completa y arreglar lo que falle.

## Al final
Arriba del todo en docs/LOG.md: qué se resolvió de A, B, C y D, el video o las capturas del contorno siguiendo al objeto, el render clay de la radio, el resultado de la prueba automática y qué quedó pendiente.
