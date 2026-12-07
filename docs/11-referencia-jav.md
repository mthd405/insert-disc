# Referencia: "Submechanophobia" de Jav (@javpixel_art)

Hacer DESPUÉS de terminar docs/10-correcciones.md. Mismo método: captura, comparar, anotar en docs/LOG.md, iterar, commit por arreglo.

## Qué es y qué se sabe
- Pieza 3D en three.js con WebGPU (#threejs #WebGPU), publicada como video 4K 60 fps: https://x.com/javpixel_art/status/2129702049667231905
- No hay código público ni página en vivo: es un video. Lo que sigue sale de mirar el cuadro, no de su código. Si Santi consigue capturas de los posts de proceso de Jav, sumarlas a docs/capturas/ y revisar esto.
- Cuadro de referencia (docs/capturas/05-referencia-jav.png, chico, sacado del video): primera persona desde una cabina de barco en un canal industrial inundado, de noche. Cabina en primer plano, oscura, con instrumental iluminado. Paredes de hormigón y metal a los costados con una fila de lámparas. Agua con reflejos fuertes. Una grúa roja al fondo. Neblina que se come la distancia.

## Por qué se ve tan real (y qué nos falta)
1. Luz motivada y visible. Cada luz de la escena tiene su fuente a la vista (las lámparas del techo) y su reflejo en el agua. Uno entiende de dónde viene cada luz. En nuestra escena la luz del interior viene de afuera pero las fuentes no se leen: son manchones de bokeh sin lugar.
2. Superficies mojadas que reflejan. Cada lámpara deja una estela de reflejo larga y temblorosa en el agua. En nuestra calle mojada eso es lo que más vende la lluvia.
3. Atmósfera. Neblina y luz volumétrica: la distancia se aclara y se enfría, y las lámparas tienen halo en el aire. Separa planos y da profundidad. Nosotros no tenemos nada de aire, ni adentro ni afuera.
4. Profundidad por capas. Primer plano oscuro con rim light (la cabina), plano medio con detalle (paredes, lámparas), fondo que se pierde en la niebla. Tres planos de valor claramente distintos.
5. Texturas con historia. Óxido, manchas, suciedad, chapas con desgaste. Nada está limpio ni es de un solo color.
6. Grade de cine. Sombras frías, luces cálidas de sodio, negros que no son negro puro, tonemapping filmico.
7. Vida. La cámara se mueve apenas (el barco), el agua se mueve, todo respira. Y el sonido arma la mitad de la experiencia.

## Qué aplicar acá (sin perder nuestro mood)
1. Fuentes de luz legibles afuera: un farol de sodio visible en el encuadre (su lámpara como forma reconocible aunque esté desenfocada), carteles con su forma, faros de autos. Que cada mancha de luz de la calle se entienda como algo.
2. Reflejos en el asfalto mojado: estelas verticales largas y temblorosas de cada fuente, que se muevan con la lluvia (charcos con ondas). Más presencia que ahora.
3. Aire: neblina húmeda afuera que aclara y enfría con la distancia, halo volumétrico alrededor de cada farol, y adentro de la cabina apenas un velo en los haces de luz que entran por el parabrisas. Probar con un pase de luz volumétrica a baja resolución, no con niebla plana.
4. Tres planos de valor: interior oscuro con rim light, vidrio con gotas en foco, calle en bokeh con neblina. Medir el valor medio de cada plano en la captura y que estén separados.
5. Texturas con desgaste en el interior: polvo en el tablero, brillo de uso en volante y palanca, marcas en el plástico, el vidrio sucio por dentro que ya existe. Sutil.
6. Grade: sombras levemente frías, luces de sodio cálidas, tonemapping AgX o ACES, negros levantados apenas.
7. Vida: una respiración mínima de la cámara en reposo (casi imperceptible), y que la lluvia, los reflejos y el tráfico nunca estén quietos.

## WebGPU: evaluar, no migrar de golpe
Jav usa el WebGPURenderer de three.js. Migrar todo nuestro pipeline (efectos de postproceso propios, shaders GLSL, máscaras) es un cambio grande y riesgoso.
1. Hacer una prueba aparte, en una rama, de lo que WebGPU nos daría (por ejemplo, el ejemplo oficial de luz volumétrica: https://threejs.org/examples/webgpu_volume_lighting.html) con nuestro interior.
2. Medir calidad y rendimiento contra lo actual y anotar en el LOG si vale la pena migrar. No migrar la escena principal sin que yo lo apruebe.

## Al final
En docs/LOG.md: capturas antes y después de cada punto, lado a lado con el cuadro de Jav, y la conclusión de la prueba de WebGPU.
