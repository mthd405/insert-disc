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
