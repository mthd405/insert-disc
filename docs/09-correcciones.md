# Correcciones, ronda 5

Leé esto entero antes de tocar nada. Mismo método: captura, comparar contra las referencias, anotar en docs/LOG.md, iterar, commit por arreglo. Después de cada cambio de interacción, correr ?prueba=flujo y actualizarla con el flujo nuevo. No termines el turno al cerrar un bloque.

Orden: A (CDs y radio), B (switch de luz), C (vidrio del conductor), D (materiales y luz), E (entorno).

## A. Interacción de CDs y radio
Flujo nuevo, de punta a punta:
1. Caja en la mano: mantener el clic y arrastrar la rota (como ahora, está bien).
2. Doble clic: abre la caja (como ahora).
3. Caja abierta: UN clic sobre el disco lo saca. Ya no doble clic, que es tosco. El cursor de texto pasa a decir "Click to take the disc".
4. Con el disco en la mano, la cámara va a la radio (como ahora, está muy bien) y el disco entra en la ranura.
5. Expulsar: el disco sale a medias y QUEDA asomado en la ranura. No vuelve solo a ningún lado. Cursor: "Click to take it out".
6. Un clic en el disco asomado: lo sacás y vuelve a su caja, y la caja a su lugar en la consola.
7. Radio vacía: el display dice "NO DISC". Ahí se puede elegir y poner cualquier otro disco.
8. Actualizar la prueba automática con este flujo exacto y pasarla con los 19 discos.

## B. Switch de la luz de la consola
La luz prendida está buenísima, pero el interruptor está flotando en el aire.
1. Montarlo en el apoyabrazos/consola: en el lateral, del lado del conductor, un botoncito encastrado en el plástico. Si ahí no queda bien, adelante o atrás del apoyabrazos, donde un auto real lo tendría. Nunca flotando.
2. Modelado como un botón real: tecla basculante o pulsador chico, con su marco, encastrado en la superficie, con un LED mínimo que indica si está prendido.
3. Clic con su sonido y el contorno de selección como el resto de lo interactivo.

## C. Vidrio del conductor
La ventana izquierda tiene gotas en una mitad y la otra mitad lisa, como si estuviera limpia. Tiene que estar mojada pareja en toda su superficie, con el escurrimiento lateral de siempre. Revisar la máscara de lluvia y las coordenadas del vidrio: probablemente la máscara o el UV cortan a la mitad. Captura antes y después.

## D. Materiales y luz: más dramático y cinematográfico
Hoy el auto se ve muy iluminado y plasticoso.
1. Bajar la luz de relleno del interior: más contraste, sombras más profundas, que la luz pegue solo donde entra de afuera.
2. Materiales menos plásticos: menos brillo especular parejo, roughness con variación, cuero con poro fino y gastado donde se toca.
3. Mantener lo que se lee: la radio, la consola y los cantos con rim light. Dramático no es negro: se entiende la forma, pero con mucho más contraste.
4. Comparar contra 00-referencia-mood.png y 01-referencia-nitidez.png en cada paso.

## E. Entorno (al final)
1. Sigue glitcheando y hay luces raras afuera. Recorrer el entorno cuadro a cuadro y en movimiento: encontrar cada luz que parpadea, aparece de golpe, se ve sin sentido o atraviesa algo, y corregirla o sacarla.
2. Después, seguir mejorando el entorno con el método de siempre, dentro del presupuesto de GPU.

## Al final
Arriba del todo en docs/LOG.md: qué se resolvió de cada bloque, capturas antes y después, el resultado de la prueba automática con el flujo nuevo, y qué quedó pendiente.
