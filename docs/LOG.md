# LOG de la sesión larga

La vara es `docs/capturas/00-referencia-mood.png`. En cada paso: captura, comparar,
anotar qué delata que es 3D, corregir.

---

## Base — el Jaguar entra en la escena
`40-base-interior-en-escena.jpg` (sin post, `?raw=1`)

Exportado desde Blender a `public/models/interior.glb`: 21.378 tris en 7 zonas más el
volante y la consola. La cámara es la que fijó el cliente. El asiento del conductor no
se dibuja (estás sentado en él), que es mejor que el clip de 1,44 m del .blend porque
ese clip también se comería el CD en la mano, que está a 26 cm.

### Contra la referencia, qué está mal

1. **El interior está iluminado, y en la foto es una silueta.** Es la diferencia más
   grande de todas. El farol de sodio entra por el parabrisas y pinta el tablero
   entero de naranja. En la referencia el tablero es casi negro y lo único que se lee
   son los cantos: el borde de la capota, el aro del volante, el filo de la consola.
2. **El grano del vinilo está a escala de cáscara de naranja.** Se ve el patrón, y
   cuando se ve el patrón deja de ser material y pasa a ser textura pegada.
3. **El parabrisas no coincide con este auto.** El vidrio sigue siendo el plano que
   hice para el proxy; la abertura real del Jaguar es otra, así que la máscara de
   lluvia moja donde no va y deja seco donde sí.
4. **Hay geometría del proxy viejo flotando**: guantera, visera y el equipo están
   puestos con las cotas del auto anterior.
5. Los negros son negro puro. En la foto nunca lo son: tienen un piso levantado con
   algo de verde.

### Iteración: luz, foco y vidrio
`41-base-luz-y-foco.jpg`

Tres correcciones sobre lo anterior:

- **El parabrisas ahora es el de este auto.** Medí la abertura real en el modelo: del
  borde delantero del techo (Z −0.337, a 85 cm del piso) al tope del tablero (Y 0.632).
  Son 30 cm de vidrio con 44° de inclinación. El proxy tenía uno casi vertical y de
  otro tamaño, así que la máscara de lluvia mojaba donde no iba.
- **El interior bajó a silueta.** Hemisférica a 0.11, ambiente a 0.045, el farol de
  sodio de 125 a 72, y el environment de la ciudad subido a 0.95. La idea es que los
  cantos los dibuje el reflejo de la calle y no una luz inventada adentro del auto.
- **El foco estaba apuntando a una cota del auto viejo** (Y 1.05, cuando el ojo ahora
  está a 0.78) y encima con una banda de foco angosta: el volante salía blando y la
  toma se leía a foto desenfocada. Ahora enfoca el parabrisas con banda ancha, que es
  como está la referencia: interior nítido, calle deshecha.

Guantera, visera y equipo quedan apagados hasta la fase 5: tienen las cotas del proxy
y en el Jaguar flotan en el aire.

### Lo que todavía está lejos
1. **El parabrisas no domina.** En la foto es una pared de agua iluminada y es lo más
   brillante del cuadro por lejos. Acá está apagado. No puedo subir la ciudad (regla
   de la sesión), así que tiene que salir de bloom y halation — fase 4.
2. **No hay halation.** En la referencia el rojo sangra sobre todo lo que toca.
3. Los negros siguen siendo negro puro, sin el piso levantado verdoso de la película.
